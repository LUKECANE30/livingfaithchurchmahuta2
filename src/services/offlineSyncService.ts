import { 
  doc, 
  setDoc, 
  deleteDoc, 
  collection, 
  addDoc,
  enableNetwork,
  disableNetwork
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getAuthHeaders } from '../lib/authSession';
import { sanitizeErrorMessage } from '../lib/errorSanitizer';
import { SyncQueueItem, SyncAction, OfflineSyncStatus } from '../types';

const QUEUE_STORAGE_KEY = 'church_offline_sync_queue';
const SIMULATED_OFFLINE_KEY = 'church_simulated_offline';
const SYNC_META_KEY = 'church_offline_sync_meta';
const SYNC_CHANNEL_NAME = 'living_faith_offline_sync_channel';

// Multi-tab sync channel
let syncBroadcastChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    syncBroadcastChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
  }
} catch {
  // BroadcastChannel unavailable
}

// State variables
let isCurrentlySyncing = false;
const listeners = new Set<(status: OfflineSyncStatus) => void>();

// Helper to read simulated offline mode
export const isSimulatedOfflineMode = (): boolean => {
  try {
    return localStorage.getItem(SIMULATED_OFFLINE_KEY) === 'true';
  } catch {
    return false;
  }
};

// Toggle simulated offline mode for testing/demoing offline capability
export const setSimulatedOfflineMode = (enabled: boolean): void => {
  try {
    if (enabled) {
      localStorage.setItem(SIMULATED_OFFLINE_KEY, 'true');
      disableNetwork(db).catch(() => {});
    } else {
      localStorage.removeItem(SIMULATED_OFFLINE_KEY);
      enableNetwork(db).catch(() => {});
    }
  } catch {
    // ignore
  }

  notifyStatusChange();
  broadcastToTabs({ type: 'SIMULATED_OFFLINE_CHANGE', enabled });

  // If brought back online, trigger sync
  if (!enabled && typeof navigator !== 'undefined' && navigator.onLine) {
    processSyncQueue().catch(() => {});
  }
};

// Check if effective network connection is online
export const isEffectiveOnline = (): boolean => {
  if (isSimulatedOfflineMode()) return false;
  if (typeof navigator !== 'undefined') {
    return navigator.onLine;
  }
  return true;
};

// Read full sync queue from client local storage
export const getSyncQueue = (): SyncQueueItem[] => {
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return [];
};

// Get only items pending sync
export const getPendingSyncQueue = (): SyncQueueItem[] => {
  return getSyncQueue().filter((item) => item.status === 'pending' || item.status === 'failed');
};

// Save queue to local storage
const saveSyncQueue = (queue: SyncQueueItem[]): void => {
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
  } catch (err) {
    console.warn("Could not save offline sync queue to local storage:", err);
  }
};

// Read last sync time
export const getLastSyncTime = (): string | null => {
  try {
    return localStorage.getItem(SYNC_META_KEY) || null;
  } catch {
    return null;
  }
};

// Save last sync time
const setLastSyncTime = (isoString: string): void => {
  try {
    localStorage.setItem(SYNC_META_KEY, isoString);
  } catch {
    // ignore
  }
};

// Get current sync status snapshot
export const getOfflineSyncStatus = (): OfflineSyncStatus => {
  const queue = getSyncQueue();
  const pending = queue.filter((i) => i.status === 'pending' || i.status === 'failed');
  return {
    isOnline: isEffectiveOnline(),
    isSyncing: isCurrentlySyncing,
    pendingCount: pending.length,
    lastSyncTime: getLastSyncTime(),
    queue,
    isSimulatedOffline: isSimulatedOfflineMode()
  };
};

// Broadcast status update to all local subscribers
const notifyStatusChange = () => {
  const status = getOfflineSyncStatus();
  listeners.forEach((listener) => {
    try {
      listener(status);
    } catch {
      // ignore
    }
  });
};

// Broadcast cross-tab message
const broadcastToTabs = (payload: unknown) => {
  try {
    syncBroadcastChannel?.postMessage(payload);
  } catch {
    // ignore
  }
};

// Add an operation to the offline sync queue
export const addToSyncQueue = (
  action: SyncAction,
  collectionName: 'members' | 'churchSettings' | 'auditLogs',
  docId: string,
  payload: any,
  description: string
): SyncQueueItem => {
  const item: SyncQueueItem = {
    id: `sync_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    action,
    collectionName,
    docId,
    payload,
    timestamp: Date.now(),
    retryCount: 0,
    status: 'pending',
    description
  };

  const queue = getSyncQueue();
  // If an existing pending item for the same docId and action exists, update it
  const existingIndex = queue.findIndex(
    (q) => q.docId === docId && q.collectionName === collectionName && q.status === 'pending'
  );

  if (existingIndex >= 0) {
    queue[existingIndex] = {
      ...queue[existingIndex],
      action,
      payload,
      timestamp: Date.now(),
      description,
      status: 'pending'
    };
  } else {
    queue.push(item);
  }

  saveSyncQueue(queue);
  notifyStatusChange();
  broadcastToTabs({ type: 'QUEUE_ITEM_ADDED', item });

  // If online, immediately initiate background sync
  if (isEffectiveOnline()) {
    setTimeout(() => {
      processSyncQueue().catch(() => {});
    }, 100);
  }

  return item;
};

// Remove or prune item from queue by queue entry id
export const removeFromSyncQueue = (id: string): void => {
  const queue = getSyncQueue().filter((item) => item.id !== id && item.docId !== id);
  saveSyncQueue(queue);
  notifyStatusChange();
  broadcastToTabs({ type: 'QUEUE_ITEM_REMOVED', id });
};

// Remove queued items matching a specific document ID and optional collection
export const removeSyncItemsByDocId = (docId: string, collectionName?: 'members' | 'churchSettings' | 'auditLogs'): void => {
  const normalizedDocId = (docId || '').toUpperCase().trim();
  const queue = getSyncQueue().filter((item) => {
    const matchesDoc = (item.docId || '').toUpperCase().trim() === normalizedDocId;
    const matchesCol = !collectionName || item.collectionName === collectionName;
    return !(matchesDoc && matchesCol);
  });
  saveSyncQueue(queue);
  notifyStatusChange();
  broadcastToTabs({ type: 'QUEUE_ITEM_REMOVED', id: docId });
};

// Clear all successfully synced items
export const clearCompletedSyncQueue = (): void => {
  const queue = getSyncQueue().filter((item) => item.status !== 'synced');
  saveSyncQueue(queue);
  notifyStatusChange();
};

// Fast fetch with abort signal to prevent network calls from hanging indefinitely
const fetchWithTimeout = async (url: string, options: RequestInit, timeoutMs = 8000): Promise<Response> => {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(id);
    return res;
  } catch (err: any) {
    clearTimeout(id);
    if (err?.name === 'AbortError') {
      throw new Error('Network request timed out');
    }
    throw err;
  }
};

// Helper to perform Firestore write with a strict timeout so UI and queue never hang
const tryFirestoreWithTimeout = async (fn: () => Promise<any>, timeoutMs = 500): Promise<boolean> => {
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Firestore timeout')), timeoutMs))
    ]);
    return true;
  } catch {
    return false;
  }
};

// Synchronize a single mutation item with central server and background cloud
const syncSingleItem = async (item: SyncQueueItem): Promise<boolean> => {
  let syncSucceeded = false;

  switch (item.action) {
    case 'CREATE_MEMBER':
    case 'RESTORE_MEMBER': {
      // 1. Central Server DB (shared across all admins)
      try {
        const apiRes = await fetchWithTimeout('/api/members', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(item.payload)
        }, 3000);
        if (apiRes.ok) {
          syncSucceeded = true;
          const docRef = doc(db, 'members', item.docId);
          setDoc(docRef, item.payload, { merge: true }).catch(() => {});
        }
      } catch {}

      if (!syncSucceeded) {
        const docRef = doc(db, 'members', item.docId);
        syncSucceeded = await tryFirestoreWithTimeout(() => setDoc(docRef, item.payload, { merge: true }), 500);
      }
      break;
    }

    case 'UPDATE_MEMBER': {
      try {
        const apiRes = await fetchWithTimeout(`/api/members/${encodeURIComponent(item.docId)}`, {
          method: 'PUT',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(item.payload)
        }, 3000);
        if (apiRes.ok) {
          syncSucceeded = true;
          const docRef = doc(db, 'members', item.docId);
          setDoc(docRef, item.payload, { merge: true }).catch(() => {});
        }
      } catch {}

      if (!syncSucceeded) {
        const docRef = doc(db, 'members', item.docId);
        syncSucceeded = await tryFirestoreWithTimeout(() => setDoc(docRef, item.payload, { merge: true }), 500);
      }
      break;
    }

    case 'DELETE_MEMBER': {
      try {
        const apiRes = await fetchWithTimeout(`/api/members/${encodeURIComponent(item.docId)}`, {
          method: 'DELETE',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(item.payload || {})
        }, 3000);
        if (apiRes.ok) {
          syncSucceeded = true;
          const docRef = doc(db, 'members', item.docId);
          setDoc(docRef, item.payload, { merge: true }).catch(() => {});
        }
      } catch {}

      if (!syncSucceeded) {
        const docRef = doc(db, 'members', item.docId);
        syncSucceeded = await tryFirestoreWithTimeout(() => setDoc(docRef, item.payload, { merge: true }), 500);
      }
      break;
    }

    case 'HARD_DELETE_MEMBER': {
      try {
        const apiRes = await fetchWithTimeout(`/api/members/${encodeURIComponent(item.docId)}?permanent=true`, {
          method: 'DELETE',
          headers: getAuthHeaders()
        }, 3000);
        if (apiRes.ok) {
          syncSucceeded = true;
          const docRef = doc(db, 'members', item.docId);
          deleteDoc(docRef).catch(() => {});
        } else if (apiRes.status === 403 || apiRes.status === 404) {
          // Do not retry unauthorized or already-removed hard deletes indefinitely
          syncSucceeded = true;
        }
      } catch {}

      if (!syncSucceeded) {
        const docRef = doc(db, 'members', item.docId);
        syncSucceeded = await tryFirestoreWithTimeout(() => deleteDoc(docRef), 500);
      }
      break;
    }

    case 'UPDATE_SETTINGS': {
      try {
        const apiRes = await fetchWithTimeout('/api/settings', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(item.payload)
        }, 3000);
        if (apiRes.ok) {
          syncSucceeded = true;
        } else if (apiRes.status === 403) {
          syncSucceeded = true; // Regular admins cannot overwrite global settings
        }
      } catch {}

      const docRef = doc(db, 'churchSettings', item.docId || 'global');
      if (syncSucceeded) {
        setDoc(docRef, item.payload, { merge: true }).catch(() => {});
      } else {
        syncSucceeded = await tryFirestoreWithTimeout(() => setDoc(docRef, item.payload, { merge: true }), 500);
      }
      break;
    }

    case 'LOG_AUDIT': {
      try {
        const apiRes = await fetchWithTimeout('/api/audit-logs', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(item.payload)
        }, 3000);
        if (apiRes.ok) syncSucceeded = true;
      } catch {}

      const logsRef = collection(db, 'auditLogs');
      if (syncSucceeded) {
        addDoc(logsRef, item.payload).catch(() => {});
      } else {
        await tryFirestoreWithTimeout(() => addDoc(logsRef, item.payload), 500);
        // Audit log is already saved in local storage, mark succeeded to prevent queue stagnation
        syncSucceeded = true;
      }
      break;
    }

    default:
      syncSucceeded = true;
      break;
  }

  return syncSucceeded;
};

// Main Sync Worker: Rapidly and concurrently synchronizes pending local mutations
export const processSyncQueue = async (): Promise<{ total: number; synced: number; failed: number }> => {
  if (isCurrentlySyncing) {
    return { total: 0, synced: 0, failed: 0 };
  }

  if (!isEffectiveOnline()) {
    notifyStatusChange();
    return { total: getPendingSyncQueue().length, synced: 0, failed: 0 };
  }

  const queue = getSyncQueue();
  const pendingItems = queue.filter((i) => i.status === 'pending' || i.status === 'failed');

  if (pendingItems.length === 0) {
    setLastSyncTime(new Date().toISOString());
    notifyStatusChange();
    return { total: 0, synced: 0, failed: 0 };
  }

  isCurrentlySyncing = true;
  notifyStatusChange();

  let syncedCount = 0;
  let failedCount = 0;

  // Process pending items concurrently in parallel batches (up to 6 at a time)
  const BATCH_SIZE = 6;
  for (let i = 0; i < pendingItems.length; i += BATCH_SIZE) {
    const batch = pendingItems.slice(i, i + BATCH_SIZE);
    
    await Promise.allSettled(
      batch.map(async (item) => {
        try {
          const success = await syncSingleItem(item);
          if (success) {
            item.status = 'synced';
            item.lastError = undefined;
            syncedCount++;
          } else {
            item.retryCount = (item.retryCount || 0) + 1;
            item.status = 'failed';
            item.lastError = 'Sync attempted; will retry when backend network is reachable.';
            failedCount++;
          }
        } catch (err: unknown) {
          console.warn(`Error synchronizing item ${item.id} (${item.action}):`, err);
          item.retryCount = (item.retryCount || 0) + 1;
          item.status = 'failed';
          item.lastError = sanitizeErrorMessage(err, 'Database sync could not be completed.');
          failedCount++;
        }
      })
    );
  }

  // Remove successfully synced items to keep storage lean and clean
  const remaining = queue.filter((i) => i.status !== 'synced');
  saveSyncQueue(remaining);

  setLastSyncTime(new Date().toISOString());
  isCurrentlySyncing = false;

  notifyStatusChange();
  broadcastToTabs({ type: 'SYNC_COMPLETED', syncedCount, failedCount });

  return {
    total: pendingItems.length,
    synced: syncedCount,
    failed: failedCount
  };
};

// Clear entire pending mutation queue (used if administrator wishes to purge stagnant entries)
export const clearAllPendingQueue = (): void => {
  saveSyncQueue([]);
  setLastSyncTime(new Date().toISOString());
  notifyStatusChange();
};

// Subscribe to offline sync status updates
export const subscribeToOfflineSync = (
  listener: (status: OfflineSyncStatus) => void
): (() => void) => {
  listeners.add(listener);
  listener(getOfflineSyncStatus());

  return () => {
    listeners.delete(listener);
  };
};

// Diagnostics helper
export const getStorageDiagnostics = () => {
  let cacheSize = 0;
  let membersCount = 0;
  try {
    const rawMembers = localStorage.getItem('church_members_cache');
    if (rawMembers) {
      membersCount = JSON.parse(rawMembers).length;
      cacheSize += rawMembers.length * 2; // UTF-16 bytes approx
    }
    const rawQueue = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (rawQueue) {
      cacheSize += rawQueue.length * 2;
    }
  } catch {
    // ignore
  }

  return {
    membersCount,
    pendingQueueCount: getPendingSyncQueue().length,
    cacheSizeBytes: cacheSize,
    cacheSizeFormatted: `${(cacheSize / 1024).toFixed(1)} KB`,
    isSimulatedOffline: isSimulatedOfflineMode(),
    isOnline: isEffectiveOnline()
  };
};

// Initialize listeners for browser events
if (typeof window !== 'undefined') {
  // Online event
  window.addEventListener('online', () => {
    notifyStatusChange();
    broadcastToTabs({ type: 'NETWORK_ONLINE' });
    // Run sync when internet connection returns
    processSyncQueue().catch(() => {});
  });

  // Offline event
  window.addEventListener('offline', () => {
    notifyStatusChange();
    broadcastToTabs({ type: 'NETWORK_OFFLINE' });
  });

  // Window focus (sync any changes made while user was away)
  window.addEventListener('focus', () => {
    if (isEffectiveOnline() && getPendingSyncQueue().length > 0) {
      processSyncQueue().catch(() => {});
    }
  });

  // Listen to broadcast messages from other open tabs
  if (syncBroadcastChannel) {
    syncBroadcastChannel.addEventListener('message', () => {
      notifyStatusChange();
    });
  }

  // Periodic background sync checker (every 25 seconds if pending items exist)
  setInterval(() => {
    if (isEffectiveOnline() && getPendingSyncQueue().length > 0 && !isCurrentlySyncing) {
      processSyncQueue().catch(() => {});
    }
  }, 25000);
}
