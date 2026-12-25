import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  where,
  Unsubscribe 
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { db, storage } from '../lib/firebase';
import { Member, DuplicateCheckResult } from '../types';
import { getChurchSettings, updateChurchSettings } from './settingsService';
import { logAuditEvent } from './auditService';
import { IMPORTED_RESPONSES } from '../data/importedResponses';
import { 
  addToSyncQueue, 
  getPendingSyncQueue, 
  isEffectiveOnline, 
  processSyncQueue,
  removeSyncItemsByDocId
} from './offlineSyncService';
import { getAuthHeaders, getSessionToken } from '../lib/authSession';

const MEMBERS_COLLECTION = 'members';
const LOCAL_MEMBERS_KEY = 'church_members_cache';

// Normalize phone numbers for reliable duplicate detection (e.g., 08031234567 vs +2348031234567)
export const normalizePhone = (phone: string): string => {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length === 13) {
    return '0' + digits.substring(3);
  }
  return digits;
};

// Sanitize member document to guarantee no undefined values and complete field structures
export const sanitizeMember = (data: Partial<Member>): Member => {
  const memId = (data.memberId || data.id || 'LFCM-000001').trim();
  return {
    id: memId,
    memberId: memId,
    fullName: (data.fullName || '').trim(),
    phoneNumber: (data.phoneNumber || '').trim(),
    dateOfBirth: data.dateOfBirth || '',
    gender: data.gender || 'Male',
    email: (data.email || '').trim(),
    address: (data.address || '').trim(),
    department: (data.department || '').trim(),
    unit: (data.unit || '').trim(),
    membershipStatus: data.membershipStatus || 'Active',
    baptismStatus: data.baptismStatus || 'Baptized',
    maritalStatus: data.maritalStatus || 'Single',
    dateJoined: data.dateJoined || '',
    emergencyContact: (data.emergencyContact || '').trim(),
    emergencyContactPhone: (data.emergencyContactPhone || '').trim(),
    photoURL: data.photoURL || '',
    photoPath: data.photoPath || '',
    notes: (data.notes || '').trim(),
    isDeleted: Boolean(data.isDeleted),
    deletedAt: data.deletedAt || null,
    deletedBy: data.deletedBy || null,
    createdAt: data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt || new Date().toISOString(),
    createdBy: data.createdBy || data.registeredBy || 'Administrator',
    registeredBy: data.registeredBy || data.createdBy || 'Administrator',
    createdByUid: data.createdByUid || undefined,
    createdByEmail: data.createdByEmail || undefined,
    updatedBy: data.updatedBy || 'Administrator',
    updatedByUid: data.updatedByUid || undefined,
    updatedByEmail: data.updatedByEmail || undefined
  };
};

// Deterministic baseline timestamp prevents fresh sessions from falsely appearing newer than real server updates
const SEED_BASELINE_MS = Date.parse('2025-01-01T00:00:00.000Z');
export const SEED_MEMBERS: Member[] = IMPORTED_RESPONSES.map((item, idx) => ({
  id: item.memberId,
  memberId: item.memberId,
  fullName: item.fullName,
  phoneNumber: item.phoneNumber,
  dateOfBirth: item.dateOfBirth,
  gender: item.gender,
  email: item.email || '',
  address: item.address || 'Mahuta, Kaduna',
  department: item.department || 'General Assembly',
  unit: item.unit || '', // Reset WSF to empty; must be selected manually by members or Super Admin
  membershipStatus: item.membershipStatus || 'Active',
  baptismStatus: item.baptismStatus || 'Baptized',
  maritalStatus: item.maritalStatus || 'Single',
  dateJoined: item.dateJoined || '2024-01-15',
  emergencyContact: item.emergencyContact || '',
  emergencyContactPhone: item.emergencyContactPhone || '',
  photoURL: item.photoURL || '',
  photoPath: item.photoPath || '',
  notes: item.notes || 'Registered via Church Form.',
  isDeleted: false,
  deletedAt: null,
  deletedBy: null,
  createdAt: new Date(SEED_BASELINE_MS + idx * 1000).toISOString(),
  updatedAt: new Date(SEED_BASELINE_MS + idx * 1000).toISOString(),
  createdBy: 'Spreadsheet Import',
  registeredBy: 'Spreadsheet Import',
  updatedBy: 'Spreadsheet Import'
}));

const WSF_RESET_MIGRATION_KEY = 'wsf_manual_assignment_reset_v2';
export const KNOWN_REMOVED_DUPLICATE_IDS = ['LFCM-000045', 'LFCM-000050', 'LFCM-000056'];
const DEDUPLICATION_MIGRATION_KEY = 'church_members_dedup_v2';

// Overlay any pending offline queue items onto the member list so uncommitted offline changes take precedence
export const overlayPendingOfflineChanges = (list: Member[]): Member[] => {
  try {
    const pending = getPendingSyncQueue().filter((q) => q.collectionName === 'members');
    if (pending.length === 0) return list;

    const result = [...list];
    for (const item of pending) {
      if (item.action === 'CREATE_MEMBER') {
        const idx = result.findIndex((m) => m.id === item.docId || m.memberId === item.docId);
        if (idx >= 0) {
          result[idx] = sanitizeMember(item.payload);
        } else {
          result.unshift(sanitizeMember(item.payload));
        }
      } else if (item.action === 'UPDATE_MEMBER' || item.action === 'RESTORE_MEMBER') {
        const idx = result.findIndex((m) => m.id === item.docId || m.memberId === item.docId);
        if (idx >= 0) {
          result[idx] = sanitizeMember({ ...result[idx], ...item.payload });
        } else if (item.payload) {
          result.unshift(sanitizeMember(item.payload));
        }
      } else if (item.action === 'DELETE_MEMBER') {
        const idx = result.findIndex((m) => m.id === item.docId || m.memberId === item.docId);
        if (idx >= 0) {
          result[idx] = { ...result[idx], isDeleted: true, ...(item.payload || {}) };
        }
      } else if (item.action === 'HARD_DELETE_MEMBER') {
        const idx = result.findIndex((m) => m.id === item.docId || m.memberId === item.docId);
        if (idx >= 0) {
          result.splice(idx, 1);
        }
      }
    }
    return result;
  } catch {
    return list;
  }
};

// Read cached members locally with one-time reset of legacy auto-assigned WSF units and duplicate removal
export const getCachedMembers = (): Member[] => {
  let baseList: Member[] = [];
  try {
    const raw = localStorage.getItem(LOCAL_MEMBERS_KEY);
    const hasReset = localStorage.getItem(WSF_RESET_MIGRATION_KEY);
    const hasDedup = localStorage.getItem(DEDUPLICATION_MIGRATION_KEY);

    if (raw) {
      let parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Automatic one-time reset of previously auto-assigned WSF units (local cache only; avoid background writes on read)
        if (!hasReset) {
          parsed = parsed.map((m: Partial<Member>) => ({
            ...m,
            unit: '' // Cleared so members and Super Admin can assign manually
          }));
          localStorage.setItem(WSF_RESET_MIGRATION_KEY, 'true');
        }

        // Automatic purge of removed duplicate IDs
        parsed = parsed.filter((m: Partial<Member>) => {
          const id = (m.memberId || m.id || '').toUpperCase();
          return !KNOWN_REMOVED_DUPLICATE_IDS.includes(id);
        });

        if (!hasDedup) {
          localStorage.setItem(DEDUPLICATION_MIGRATION_KEY, 'true');
        }

        const map = new Map<string, Member>();
        // Ensure all baseline SEED_MEMBERS (including spreadsheet imports) are always present
        for (const s of SEED_MEMBERS) {
          const sanitized = sanitizeMember(s);
          const key = sanitized.memberId.toUpperCase();
          if (!KNOWN_REMOVED_DUPLICATE_IDS.includes(key)) {
            map.set(key, sanitized);
          }
        }
        // Overlay existing cached records (retaining user modifications & offline records)
        for (const rawItem of parsed) {
          const sanitized = sanitizeMember(rawItem);
          const key = (sanitized.memberId || sanitized.id || '').toUpperCase();
          if (key && !KNOWN_REMOVED_DUPLICATE_IDS.includes(key)) {
            if (map.has(key)) {
              map.set(key, { ...map.get(key)!, ...sanitized });
            } else {
              map.set(key, sanitized);
            }
          }
        }
        baseList = Array.from(map.values()).filter(
          (m) => !KNOWN_REMOVED_DUPLICATE_IDS.includes((m.memberId || m.id || '').toUpperCase())
        );
        try {
          localStorage.setItem(LOCAL_MEMBERS_KEY, JSON.stringify(baseList));
        } catch {}
      }
    } else if (!hasReset) {
      localStorage.setItem(WSF_RESET_MIGRATION_KEY, 'true');
    }
  } catch {
    // ignore
  }

  if (baseList.length === 0) {
    baseList = SEED_MEMBERS
      .filter((m) => !KNOWN_REMOVED_DUPLICATE_IDS.includes(m.memberId.toUpperCase()))
      .map((m) => sanitizeMember(m));
  }

  return overlayPendingOfflineChanges(baseList);
};

// Write members to cache
export const setCachedMembers = (members: Member[]): void => {
  try {
    const sanitized = members
      .filter((m) => !KNOWN_REMOVED_DUPLICATE_IDS.includes((m.memberId || m.id || '').toUpperCase()))
      .map((m) => sanitizeMember(m));
    localStorage.setItem(LOCAL_MEMBERS_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore
  }
};

// Cross-tab and multi-instance broadcast channel for instantaneous local synchronization
const SYNC_CHANNEL_NAME = 'living_faith_members_sync';
let syncChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
  }
} catch {
  // BroadcastChannel unavailable
}

export const notifyMemberUpdate = (type: 'CREATED' | 'UPDATED' | 'DELETED', member: Member) => {
  try {
    syncChannel?.postMessage({ type, member, timestamp: Date.now() });
  } catch {
    // ignore
  }
};

// Subscribe to real-time members collection across all administrators
export const subscribeToMembers = (
  callback: (members: Member[]) => void,
  onError?: (err: Error) => void
): Unsubscribe => {
  const membersRef = collection(db, MEMBERS_COLLECTION);
  
  // 1. Provide instant cached data immediately for zero perceived latency
  const initial = getCachedMembers();
  callback(initial);

  // 2. Immediately trigger a read-only active fetch from the central shared server database
  // to display all members registered by every administrator right away
  fetchAllMembersFromDatabase(false).then((res) => {
    if (res.members && res.members.length > 0) {
      callback(res.members);
    }
  }).catch(() => {});

  // 3. Connect to live Central Server SSE stream (authenticated) for instant real-time multi-admin sync
  let eventSource: EventSource | null = null;
  try {
    const token = getSessionToken();
    if (typeof window !== 'undefined' && 'EventSource' in window && token) {
      eventSource = new EventSource(`/api/members/events?token=${encodeURIComponent(token)}`);
      eventSource.addEventListener('members_updated', () => {
        // Read-only fetch avoids echo-writing stale local caches back to the server
        fetchAllMembersFromDatabase(false).then((res) => {
          if (res.members && res.members.length > 0) {
            callback(res.members);
          }
        }).catch(() => {});
      });
      eventSource.onerror = () => {
        // SSE reconnection handled automatically by browser; fallback polling active
      };
    }
  } catch {
    // EventSource fallback
  }

  // Multi-tab sync listener
  const handleTabBroadcast = () => {
    const updated = getCachedMembers();
    callback(updated);
  };
  if (syncChannel) {
    try {
      syncChannel.addEventListener('message', handleTabBroadcast);
    } catch {
      // ignore
    }
  }

  try {
    const unsubscribe = onSnapshot(
      membersRef,
      (snapshot) => {
        if (!snapshot.empty) {
          const membersList: Member[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as Partial<Member>;
            membersList.push(sanitizeMember({ ...data, id: docSnap.id, memberId: data.memberId || docSnap.id }));
          });

          // Always merge with existing cached / central server members so new members from other admins are never lost
          const currentCached = getCachedMembers();
          const map = new Map<string, Member>();
          for (const s of SEED_MEMBERS) {
            const key = s.memberId.toUpperCase();
            if (!KNOWN_REMOVED_DUPLICATE_IDS.includes(key)) {
              map.set(key, s);
            }
          }
          for (const m of currentCached) {
            const key = (m.memberId || m.id).toUpperCase();
            if (!KNOWN_REMOVED_DUPLICATE_IDS.includes(key)) {
              map.set(key, m);
            }
          }
          for (const m of membersList) {
            const key = (m.memberId || m.id).toUpperCase();
            if (KNOWN_REMOVED_DUPLICATE_IDS.includes(key)) continue;
            if (!map.has(key)) {
              map.set(key, m);
            } else {
              const existing = map.get(key)!;
              map.set(key, mergeMemberRecords(existing, m));
            }
          }
          const merged = Array.from(map.values()).filter(
            (m) => !KNOWN_REMOVED_DUPLICATE_IDS.includes((m.memberId || m.id).toUpperCase())
          );
          const finalWithPending = overlayPendingOfflineChanges(merged);
          setCachedMembers(finalWithPending);
          callback(finalWithPending);
        } else {
          // If Firestore is empty, query central server
          fetchAllMembersFromDatabase().then((res) => {
            callback(res.members);
          });
        }
      },
      (error) => {
        // Fallback to central server query and local storage
        fetchAllMembersFromDatabase().then((res) => {
          callback(res.members);
        }).catch(() => {
          callback(getCachedMembers());
        });
        if (onError) onError(error);
      }
    );

    return () => {
      unsubscribe();
      if (eventSource) {
        try {
          eventSource.close();
        } catch {}
      }
      if (syncChannel) {
        try {
          syncChannel.removeEventListener('message', handleTabBroadcast);
        } catch {
          // ignore
        }
      }
    };
  } catch (err) {
    callback(getCachedMembers());
    return () => {
      if (eventSource) {
        try {
          eventSource.close();
        } catch {}
      }
      if (syncChannel) {
        try {
          syncChannel.removeEventListener('message', handleTabBroadcast);
        } catch {
          // ignore
        }
      }
    };
  }
};

// Seed initial members into Firestore if empty
export const seedInitialMembers = async (): Promise<void> => {
  try {
    for (const member of SEED_MEMBERS) {
      const sanitized = sanitizeMember(member);
      const docRef = doc(db, MEMBERS_COLLECTION, sanitized.id);
      await setDoc(docRef, sanitized, { merge: true });
    }
    const settings = await getChurchSettings();
    await updateChurchSettings({ nextSequenceNumber: Math.max(settings.nextSequenceNumber || 1, SEED_MEMBERS.length + 1) });
  } catch (error) {
    console.warn("Could not seed initial members to Firestore:", error);
  }
};

const isGenericCreatorLabel = (val?: string): boolean => {
  if (!val) return true;
  const norm = val.toLowerCase().trim();
  return norm === '' || norm === 'administrator' || norm === 'admin' || norm === 'unknown';
};

const mergeMemberRecords = (base: Member, incoming: Member): Member => {
  const baseTime = new Date(base.updatedAt || base.createdAt || 0).getTime();
  const incTime = new Date(incoming.updatedAt || incoming.createdAt || 0).getTime();
  const newer = incTime > baseTime ? incoming : base;
  const older = incTime > baseTime ? base : incoming;

  const preservedCreatedBy = !isGenericCreatorLabel(older.createdBy)
    ? older.createdBy
    : (newer.createdBy || older.createdBy || 'Administrator');
  const preservedRegisteredBy = older.registeredBy || newer.registeredBy || preservedCreatedBy;

  return sanitizeMember({
    ...older,
    ...newer,
    id: base.id || incoming.id,
    memberId: base.memberId || incoming.memberId,
    createdAt: older.createdAt || newer.createdAt,
    createdBy: preservedCreatedBy,
    registeredBy: preservedRegisteredBy,
    createdByUid: older.createdByUid || newer.createdByUid,
    createdByEmail: older.createdByEmail || newer.createdByEmail
  });
};

// Actively query and reconcile all registered members across all administrators
export const fetchAllMembersFromDatabase = async (
  forcePushLocal = false
): Promise<{ members: Member[]; totalCount: number; source: 'database' | 'firestore' | 'cache'; newOrUpdatedCount: number }> => {
  const mergedMap = new Map<string, Member>();
  let source: 'database' | 'firestore' | 'cache' = 'cache';
  let newOrUpdatedCount = 0;

  const pendingQueue = getPendingSyncQueue().filter((q) => q.collectionName === 'members');

  // 1. Query Central Church Database Server (Shared across all admins)
  if (getSessionToken()) {
    try {
      // Only push local records during explicit manual sync when there are queued offline mutations
      if (forcePushLocal && pendingQueue.length > 0) {
        const cached = getCachedMembers();
        const syncRes = await fetch('/api/members/sync', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ members: cached })
        });
        if (syncRes.ok) {
          const syncData = await syncRes.json();
          if (syncData.success && Array.isArray(syncData.members)) {
            for (const raw of syncData.members) {
              const sanitized = sanitizeMember(raw);
              const key = sanitized.memberId.toUpperCase();
              if (!KNOWN_REMOVED_DUPLICATE_IDS.includes(key)) {
                mergedMap.set(key, sanitized);
              }
            }
            source = 'database';
            newOrUpdatedCount += syncData.newOrUpdated || 0;
          }
        }
      } else {
        // Read-only authoritative GET prevents stale local caches from overwriting server edits
        const getRes = await fetch('/api/members', {
          headers: getAuthHeaders()
        });
        if (getRes.ok) {
          const getData = await getRes.json();
          if (getData.success && Array.isArray(getData.members)) {
            for (const raw of getData.members) {
              const sanitized = sanitizeMember(raw);
              const key = sanitized.memberId.toUpperCase();
              if (!KNOWN_REMOVED_DUPLICATE_IDS.includes(key)) {
                mergedMap.set(key, sanitized);
              }
            }
            source = 'database';
          }
        }
      }
    } catch (err) {
      console.warn("Central server database query note:", err);
    }
  }

  // 2. Also query and merge Cloud Firestore records when reachable (never skip when server has data)
  if (isEffectiveOnline()) {
    try {
      const membersRef = collection(db, MEMBERS_COLLECTION);
      const snap = await Promise.race([
        getDocs(membersRef),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000))
      ]);

      if (snap && !snap.empty) {
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Partial<Member>;
          const firestoreMember = sanitizeMember({ ...data, id: docSnap.id, memberId: data.memberId || docSnap.id });
          const key = firestoreMember.memberId.toUpperCase();
          if (KNOWN_REMOVED_DUPLICATE_IDS.includes(key)) return;

          if (!mergedMap.has(key)) {
            mergedMap.set(key, firestoreMember);
            newOrUpdatedCount++;
            if (source === 'cache') source = 'firestore';
          } else {
            const current = mergedMap.get(key)!;
            const merged = mergeMemberRecords(current, firestoreMember);
            if (merged.updatedAt !== current.updatedAt) {
              mergedMap.set(key, merged);
              newOrUpdatedCount++;
            }
          }
        });
      }
    } catch {
      // Cloud Firestore notice handled gracefully when central server is active
    }
  }

  // 3. If records were retrieved from the shared server/Firestore, overlay pending offline changes & cache
  if (mergedMap.size > 0) {
    const combinedMembers = Array.from(mergedMap.values());
    const finalWithPending = overlayPendingOfflineChanges(combinedMembers);
    setCachedMembers(finalWithPending);
    return {
      members: finalWithPending,
      totalCount: finalWithPending.length,
      source,
      newOrUpdatedCount
    };
  }

  // 4. Fallback to local cache
  const cached = getCachedMembers();
  return {
    members: cached,
    totalCount: cached.length,
    source: 'cache',
    newOrUpdatedCount: 0
  };
};

// Periodic database sync algorithm that regularly checks the database and updates the list
export const startPeriodicMemberSync = (
  onUpdate: (members: Member[]) => void,
  intervalSeconds = 6
): (() => void) => {
  let isRunning = false;
  let lastKnownFingerprint = '';

  const computeFingerprint = (list: Member[]): string => {
    return `${list.length}-${list.map((m) => `${m.memberId}:${m.updatedAt}:${m.isDeleted}`).join('|')}`;
  };

  const executeSync = async () => {
    if (isRunning) return;
    isRunning = true;
    try {
      const result = await fetchAllMembersFromDatabase();
      const currentFingerprint = computeFingerprint(result.members);
      if (currentFingerprint !== lastKnownFingerprint) {
        lastKnownFingerprint = currentFingerprint;
        onUpdate(result.members);
      }
    } catch {
      // Ignore background sync errors
    } finally {
      isRunning = false;
    }
  };

  // Initial immediate check
  executeSync();

  // Regular periodic interval (every 15 seconds)
  const intervalId = setInterval(executeSync, intervalSeconds * 1000);

  // Tab focus / visibility change trigger (when user returns to the tab)
  const handleVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      executeSync();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  // Window focus trigger
  const handleFocus = () => {
    executeSync();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', executeSync);
  }

  return () => {
    clearInterval(intervalId);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', executeSync);
    }
  };
};

// Generate next unique Member ID from the shared server database to prevent multi-admin ID collisions
export const generateNextMemberId = async (): Promise<string> => {
  // 1. Query central server atomic ID allocator first when authenticated & online
  if (getSessionToken() && isEffectiveOnline()) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      const res = await fetch('/api/members/next-id', {
        headers: getAuthHeaders(),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.nextMemberId) {
          return String(data.nextMemberId);
        }
      }
    } catch {
      // fallback to local max sequence
    }
  }

  // 2. Fallback: compute max sequence across cached records
  try {
    const settings = await getChurchSettings();
    const prefix = (settings.memberIdPrefix || 'LFCM').trim().toUpperCase();
    const existing = getCachedMembers();
    const existingIds = new Set(existing.map((m) => m.memberId.toUpperCase()));

    let maxSeq = 0;
    for (const m of existing) {
      const match = (m.memberId || m.id || '').match(/(\d+)$/);
      const seq = match ? parseInt(match[1], 10) || 0 : 0;
      if (seq > maxSeq) maxSeq = seq;
    }

    let currentSeq = Math.max(settings.nextSequenceNumber || 1, maxSeq + 1);
    while (
      existingIds.has(`${prefix}-${String(currentSeq).padStart(6, '0')}`) ||
      KNOWN_REMOVED_DUPLICATE_IDS.includes(`${prefix}-${String(currentSeq).padStart(6, '0')}`)
    ) {
      currentSeq++;
    }

    return `${prefix}-${String(currentSeq).padStart(6, '0')}`;
  } catch (error) {
    console.warn("Fallback sequence generation:", error);
    const existing = getCachedMembers();
    const count = existing.length + 1;
    return `LFCM-${String(count).padStart(6, '0')}`;
  }
};

// Duplicate detection check
export const checkForDuplicates = (
  fullName: string,
  phoneNumber: string,
  email?: string,
  excludeMemberId?: string
): DuplicateCheckResult => {
  const members = getCachedMembers().filter((m) => !m.isDeleted && m.memberId !== excludeMemberId);
  const normalizedInputPhone = normalizePhone(phoneNumber);
  const normalizedInputName = fullName.trim().toLowerCase();
  const normalizedInputEmail = email ? email.trim().toLowerCase() : '';

  const matches: Member[] = [];
  let matchedField: 'phoneNumber' | 'fullName' | 'email' | undefined;

  for (const m of members) {
    const phoneMatch = normalizedInputPhone && normalizePhone(m.phoneNumber) === normalizedInputPhone;
    const nameMatch = normalizedInputName && m.fullName.trim().toLowerCase() === normalizedInputName;
    const emailMatch = normalizedInputEmail && m.email && m.email.trim().toLowerCase() === normalizedInputEmail;

    if (phoneMatch) {
      matches.push(m);
      matchedField = 'phoneNumber';
    } else if (nameMatch) {
      matches.push(m);
      matchedField = 'fullName';
    } else if (emailMatch) {
      matches.push(m);
      matchedField = 'email';
    }
  }

  return {
    hasDuplicate: matches.length > 0,
    matches,
    matchedField
  };
};

// Upload member photo with ultra-fast storage race & DataURL fallback
export const uploadMemberPhoto = async (
  memberId: string,
  imageBlob: Blob
): Promise<{ photoURL: string; photoPath: string }> => {
  const photoPath = `member-photos/${memberId}/profile.jpg`;

  const getDataUrl = (): Promise<string> =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(imageBlob);
    });

  const uploadTask = async (): Promise<{ photoURL: string; photoPath: string }> => {
    const storageRef = ref(storage, photoPath);
    const snapshot = await uploadBytes(storageRef, imageBlob, {
      contentType: imageBlob.type || 'image/jpeg',
    });
    const photoURL = await getDownloadURL(snapshot.ref);
    return { photoURL, photoPath };
  };

  try {
    // 1.5-second fast race: if Storage completes swiftly use it; otherwise fallback to instant compressed Data URL
    const result = await Promise.race([
      uploadTask(),
      new Promise<{ photoURL: string; photoPath: string }>((_, reject) =>
        setTimeout(() => reject(new Error('Storage upload timeout')), 1500)
      )
    ]);
    return result;
  } catch {
    const dataUrl = await getDataUrl();
    return {
      photoURL: dataUrl,
      photoPath: `local-photos/${memberId}/profile.jpg`
    };
  }
};

// Delete member photo from Storage
export const deleteMemberPhoto = async (photoPath?: string): Promise<void> => {
  if (!photoPath || photoPath.startsWith('local-photos/')) return;
  try {
    const storageRef = ref(storage, photoPath);
    await Promise.race([
      deleteObject(storageRef),
      new Promise<void>((resolve) => setTimeout(resolve, 1500))
    ]);
  } catch (error) {
    console.warn("Could not delete photo from storage:", error);
  }
};

// Create a new member with immediate local update, atomic server ID assignment, and real-time sync across all Administrator profiles
export const createMember = async (
  memberData: Omit<Member, 'id' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  adminUid: string,
  adminName: string,
  adminEmail?: string
): Promise<Member> => {
  const docId = memberData.memberId || `LFCM-${String(Date.now()).slice(-6)}`;
  const resolvedName = adminName || adminEmail || adminUid || 'Administrator';
  const now = new Date().toISOString();

  let newMember: Member = sanitizeMember({
    ...memberData,
    id: docId,
    memberId: docId,
    isDeleted: false,
    deletedAt: null,
    deletedBy: null,
    createdAt: now,
    updatedAt: now,
    createdBy: resolvedName,
    registeredBy: resolvedName,
    createdByUid: adminUid || undefined,
    createdByEmail: adminEmail ? adminEmail.toLowerCase() : undefined,
    updatedBy: resolvedName,
    updatedByUid: adminUid || undefined,
    updatedByEmail: adminEmail ? adminEmail.toLowerCase() : undefined
  });

  // 1. Update local cache immediately for instant UI feedback (Local store first)
  const cached = getCachedMembers();
  const normalizedId = docId.toUpperCase().trim();
  const filtered = cached.filter((m) => 
    (m.id || '').toUpperCase().trim() !== normalizedId && 
    (m.memberId || '').toUpperCase().trim() !== normalizedId
  );
  setCachedMembers([newMember, ...filtered]);

  // 2. Add to offline sync queue (guarantees persistence and sync upon reconnection)
  addToSyncQueue(
    'CREATE_MEMBER',
    'members',
    newMember.id,
    newMember,
    `Registered new member: ${newMember.fullName} (${newMember.memberId})`
  );

  // 3. Send directly to Central Server API with auth headers & timeout
  if (getSessionToken()) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const apiRes = await fetch('/api/members', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ ...newMember, adminName: resolvedName }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (apiRes.ok) {
        const resData = await apiRes.json();
        removeSyncItemsByDocId(docId, 'members');
        if (resData?.member) {
          const savedFromServer = sanitizeMember(resData.member);
          // Reconcile if server assigned a collision-free memberId
          const latestCached = getCachedMembers().filter(
            (m) =>
              m.memberId.toUpperCase() !== docId.toUpperCase() &&
              m.memberId.toUpperCase() !== savedFromServer.memberId.toUpperCase()
          );
          setCachedMembers([savedFromServer, ...latestCached]);
          newMember = savedFromServer;
        }
      }
    } catch (err) {
      console.warn("Central server member registration write note:", err);
    }
  }

  // 4. Broadcast to concurrent tabs/windows
  notifyMemberUpdate('CREATED', newMember);

  // 5. If online, attempt direct background sync with Cloud Firestore
  if (isEffectiveOnline()) {
    const docRef = doc(db, MEMBERS_COLLECTION, newMember.id);
    setDoc(docRef, newMember, { merge: true }).catch((err) => {
      console.warn("Firestore write queued for offline sync:", err);
    });
  }

  // 6. Log audit event in background
  logAuditEvent(
    'MEMBER_CREATED',
    adminUid,
    resolvedName,
    'member',
    `Registered new church member: ${newMember.fullName} (${newMember.memberId})`,
    newMember.memberId,
    { department: newMember.department, unit: newMember.unit, registeredBy: resolvedName }
  ).catch(() => {});

  return newMember;
};

// Update an existing member while strictly preserving original creator/registration accountability fields
export const updateMember = async (
  memberId: string,
  updates: Partial<Member>,
  adminUid: string,
  adminName: string,
  adminEmail?: string
): Promise<Member> => {
  const cached = getCachedMembers();
  const normalizedTarget = (memberId || '').toUpperCase().trim();
  const existing = cached.find((m) => 
    (m.memberId && m.memberId.toUpperCase().trim() === normalizedTarget) || 
    (m.id && m.id.toUpperCase().trim() === normalizedTarget)
  );
  const resolvedName = adminName || adminEmail || adminUid || 'Administrator';

  const preservedCreatedBy = existing?.createdBy || updates.createdBy || resolvedName;
  const preservedRegisteredBy = existing?.registeredBy || preservedCreatedBy;

  const merged: Partial<Member> = {
    ...(existing || {}),
    ...updates,
    id: existing?.id || memberId,
    memberId: existing?.memberId || memberId,
    createdAt: existing?.createdAt || updates.createdAt || new Date().toISOString(),
    createdBy: preservedCreatedBy,
    registeredBy: preservedRegisteredBy,
    createdByUid: existing?.createdByUid || updates.createdByUid || undefined,
    createdByEmail: existing?.createdByEmail || updates.createdByEmail || undefined,
    updatedAt: new Date().toISOString(),
    updatedBy: resolvedName,
    updatedByUid: adminUid || undefined,
    updatedByEmail: adminEmail ? adminEmail.toLowerCase() : undefined
  };

  let updatedMember: Member = sanitizeMember(merged);

  const updatedCache = cached.map((m) =>
    (m.memberId && m.memberId.toUpperCase().trim() === normalizedTarget) ||
    (m.id && m.id.toUpperCase().trim() === normalizedTarget) ? updatedMember : m
  );
  if (!updatedCache.some((m) => 
    (m.memberId && m.memberId.toUpperCase().trim() === normalizedTarget) ||
    (m.id && m.id.toUpperCase().trim() === normalizedTarget)
  )) {
    updatedCache.unshift(updatedMember);
  }
  setCachedMembers(updatedCache);

  // Add to offline sync queue
  addToSyncQueue(
    'UPDATE_MEMBER',
    'members',
    updatedMember.id,
    updatedMember,
    `Updated profile for: ${updatedMember.fullName} (${updatedMember.memberId})`
  );

  // Send directly to Central Server API with auth headers & timeout
  if (getSessionToken()) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const apiRes = await fetch(`/api/members/${encodeURIComponent(updatedMember.memberId)}`, {
        method: 'PUT',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ ...updatedMember, adminName: resolvedName }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (apiRes.ok) {
        const resData = await apiRes.json();
        removeSyncItemsByDocId(updatedMember.id, 'members');
        if (resData?.member) {
          updatedMember = sanitizeMember(resData.member);
          const refreshedCache = getCachedMembers().map((m) =>
            (m.memberId || m.id).toUpperCase().trim() === normalizedTarget ? updatedMember : m
          );
          setCachedMembers(refreshedCache);
        }
      }
    } catch (err) {
      console.warn("Central server member update note:", err);
    }
  }

  // Broadcast to concurrent tabs/windows
  notifyMemberUpdate('UPDATED', updatedMember);

  // If online, perform direct write
  if (isEffectiveOnline()) {
    const docRef = doc(db, MEMBERS_COLLECTION, updatedMember.id);
    setDoc(docRef, updatedMember, { merge: true }).catch((err) => {
      console.warn("Firestore update queued for background sync:", err);
    });
  }

  logAuditEvent(
    'MEMBER_UPDATED',
    adminUid,
    resolvedName,
    'member',
    `Updated profile for member: ${updatedMember.fullName} (${updatedMember.memberId})`,
    updatedMember.memberId,
    updates
  ).catch(() => {});

  return updatedMember;
};

// Soft delete member with instant propagation
export const softDeleteMember = async (
  memberId: string,
  adminUid: string,
  adminName: string,
  adminEmail?: string
): Promise<void> => {
  const cached = getCachedMembers();
  const member = cached.find((m) => m.memberId === memberId || m.id === memberId);
  const now = new Date().toISOString();
  const resolvedName = adminName || adminEmail || adminUid;

  const softDeleted: Member = sanitizeMember({
    ...(member || { memberId, id: memberId, fullName: 'Church Member', phoneNumber: '0000000000', dateOfBirth: '2000-01-01' }),
    isDeleted: true,
    deletedAt: now,
    deletedBy: resolvedName,
    updatedAt: now,
    updatedBy: resolvedName,
    updatedByUid: adminUid || undefined,
    updatedByEmail: adminEmail ? adminEmail.toLowerCase() : undefined
  });

  const updatedCache = cached.map((m) =>
    m.memberId === memberId || m.id === memberId ? softDeleted : m
  );
  setCachedMembers(updatedCache);
  notifyMemberUpdate('DELETED', softDeleted);

  addToSyncQueue(
    'DELETE_MEMBER',
    'members',
    softDeleted.id,
    softDeleted,
    `Soft-deleted member: ${softDeleted.fullName} (${softDeleted.memberId})`
  );

  if (getSessionToken()) {
    try {
      const apiRes = await fetch(`/api/members/${encodeURIComponent(softDeleted.memberId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ adminName: resolvedName })
      });
      if (apiRes.ok) {
        removeSyncItemsByDocId(softDeleted.id, 'members');
      }
    } catch (err) {
      console.warn("Central server member delete note:", err);
    }
  }

  if (isEffectiveOnline()) {
    const docRef = doc(db, MEMBERS_COLLECTION, softDeleted.id);
    setDoc(docRef, softDeleted, { merge: true }).catch(() => {});
  }

  logAuditEvent(
    'MEMBER_DELETED',
    adminUid,
    resolvedName,
    'member',
    `Soft-deleted member record: ${softDeleted.fullName} (${softDeleted.memberId})`,
    softDeleted.memberId
  ).catch(() => {});
};

// Restore soft-deleted member with instant propagation
export const restoreMember = async (
  memberId: string,
  adminUid: string,
  adminName: string,
  adminEmail?: string
): Promise<void> => {
  const cached = getCachedMembers();
  const member = cached.find((m) => m.memberId === memberId || m.id === memberId);
  const now = new Date().toISOString();
  const resolvedName = adminName || adminEmail || adminUid;

  const restored: Member = sanitizeMember({
    ...(member || { memberId, id: memberId, fullName: 'Church Member', phoneNumber: '0000000000', dateOfBirth: '2000-01-01' }),
    isDeleted: false,
    deletedAt: null,
    deletedBy: null,
    updatedAt: now,
    updatedBy: resolvedName,
    updatedByUid: adminUid || undefined,
    updatedByEmail: adminEmail ? adminEmail.toLowerCase() : undefined
  });

  const updatedCache = cached.map((m) =>
    m.memberId === memberId || m.id === memberId ? restored : m
  );
  setCachedMembers(updatedCache);
  notifyMemberUpdate('UPDATED', restored);

  addToSyncQueue(
    'RESTORE_MEMBER',
    'members',
    restored.id,
    restored,
    `Restored member record: ${restored.fullName} (${restored.memberId})`
  );

  if (getSessionToken()) {
    try {
      const apiRes = await fetch(`/api/members/${encodeURIComponent(restored.memberId)}`, {
        method: 'PUT',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ isDeleted: false, deletedAt: null, deletedBy: null, adminName: resolvedName })
      });
      if (apiRes.ok) {
        removeSyncItemsByDocId(restored.id, 'members');
      }
    } catch {}
  }

  if (isEffectiveOnline()) {
    const docRef = doc(db, MEMBERS_COLLECTION, restored.id);
    setDoc(docRef, restored, { merge: true }).catch(() => {});
  }

  logAuditEvent(
    'MEMBER_RESTORED',
    adminUid,
    resolvedName,
    'member',
    `Restored church member record: ${restored.fullName} (${restored.memberId})`,
    restored.memberId
  ).catch(() => {});
};

// Hard delete member (Super Admin only)
export const hardDeleteMember = async (
  memberId: string,
  adminUid: string,
  adminName: string
): Promise<void> => {
  const cached = getCachedMembers();
  const index = cached.findIndex((m) => m.memberId === memberId || m.id === memberId);
  const member = index >= 0 ? cached[index] : null;

  // Enforce Super Admin check on the server first before destroying local record
  if (getSessionToken()) {
    const apiRes = await fetch(`/api/members/${encodeURIComponent(memberId)}?permanent=true`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (apiRes.status === 403) {
      throw new Error('Only a Super Administrator can permanently delete a member record.');
    }
    if (apiRes.ok) {
      removeSyncItemsByDocId(memberId, 'members');
    }
  } else {
    addToSyncQueue(
      'HARD_DELETE_MEMBER',
      'members',
      memberId,
      null,
      `Permanently removed member: ${member?.fullName || memberId}`
    );
  }

  if (member?.photoPath) {
    await deleteMemberPhoto(member.photoPath);
  }

  const filtered = cached.filter((m) => m.memberId !== memberId && m.id !== memberId);
  setCachedMembers(filtered);
  notifyMemberUpdate('DELETED', member || ({ id: memberId, memberId } as any));

  if (isEffectiveOnline()) {
    const docRef = doc(db, MEMBERS_COLLECTION, memberId);
    deleteDoc(docRef).catch(() => {});
  }

  if (member) {
    logAuditEvent(
      'MEMBER_DELETED',
      adminUid,
      adminName,
      'member',
      `Permanently removed member: ${member.fullName} (${member.memberId})`,
      member.memberId
    ).catch(() => {});
  }
};

// Bulk import/sync all Google Form spreadsheet responses
export const importSpreadsheetResponses = async (adminUid = 'admin', adminName = 'Administrator'): Promise<{ importedCount: number; updatedCount: number }> => {
  const currentMembers = getCachedMembers();
  const memberMap = new Map<string, Member>();
  
  // Index existing by phone or full name
  currentMembers.forEach((m) => {
    if (m.phoneNumber) memberMap.set(normalizePhone(m.phoneNumber), m);
    if (m.fullName) memberMap.set(m.fullName.toLowerCase().trim(), m);
  });

  let importedCount = 0;
  let updatedCount = 0;
  const mergedMembers: Member[] = [...currentMembers];

  for (const item of SEED_MEMBERS) {
    const phoneKey = normalizePhone(item.phoneNumber);
    const nameKey = item.fullName.toLowerCase().trim();
    const existing = memberMap.get(phoneKey) || memberMap.get(nameKey);

    if (existing) {
      // Update existing
      const idx = mergedMembers.findIndex((m) => m.memberId === existing.memberId || m.id === existing.id);
      if (idx !== -1) {
        mergedMembers[idx] = sanitizeMember({
          ...mergedMembers[idx],
          ...item,
          id: mergedMembers[idx].id,
          memberId: mergedMembers[idx].memberId,
          updatedAt: new Date().toISOString()
        });
        updatedCount++;
      }
    } else {
      // Add new
      mergedMembers.push(sanitizeMember(item));
      importedCount++;
    }
  }

  // Save to local cache
  setCachedMembers(mergedMembers);

  // Sync to Central Database Server
  try {
    fetch('/api/members/sync', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ members: mergedMembers, adminName })
    }).catch(() => {});
  } catch {}

  // Sync to Firestore
  try {
    for (const member of mergedMembers) {
      const docRef = doc(db, MEMBERS_COLLECTION, member.id);
      await setDoc(docRef, member, { merge: true });
    }
    const settings = await getChurchSettings();
    const nextSeq = Math.max(settings.nextSequenceNumber || 1, mergedMembers.length + 1);
    await updateChurchSettings({ nextSequenceNumber: nextSeq });
  } catch (err) {
    console.warn("Firestore sync note during spreadsheet import:", err);
  }

  await logAuditEvent(
    'DATA_EXPORTED',
    adminUid,
    adminName,
    'member',
    `Imported ${importedCount} members and updated ${updatedCount} records from Google Form spreadsheet responses.`
  );

  return { importedCount, updatedCount };
};

// Reset all members' WSF cell fellowship assignments to unassigned (for manual assignment by members and super admin)
export const resetAllMembersWSF = async (
  adminUid: string,
  adminName: string
): Promise<{ count: number }> => {
  const currentMembers = getCachedMembers();
  const timestamp = new Date().toISOString();
  const adminIdentifier = adminName || adminUid || 'Super Admin';

  const updatedMembers: Member[] = currentMembers.map((m) => ({
    ...m,
    unit: '', // Explicitly cleared
    updatedAt: timestamp,
    updatedBy: adminIdentifier
  }));

  // Update local persistent cache immediately
  setCachedMembers(updatedMembers);
  localStorage.setItem(WSF_RESET_MIGRATION_KEY, 'true');

  // Background non-blocking sync to Firestore
  try {
    const promises = updatedMembers.map((m) => {
      const docRef = doc(db, MEMBERS_COLLECTION, m.id);
      return setDoc(docRef, { unit: '', updatedAt: timestamp, updatedBy: adminIdentifier }, { merge: true }).catch(() => {});
    });
    // Give up to 2 seconds without hanging
    await Promise.race([
      Promise.all(promises),
      new Promise((resolve) => setTimeout(resolve, 2000))
    ]);
  } catch (err) {
    console.warn("Firestore bulk WSF reset notice:", err);
  }

  // Audit event log
  try {
    await logAuditEvent(
      'MEMBER_UPDATED',
      adminUid,
      adminName,
      'member',
      `Reset all ${updatedMembers.length} member WSF assignments to unassigned. All members will now be assigned manually.`,
      'ALL_MEMBERS',
      { action: 'WSF_RESET_ALL', count: updatedMembers.length }
    );
  } catch {
    // ignore
  }

  return { count: updatedMembers.length };
};

// Manually assign a member's WSF Cell Fellowship center
export const assignMemberWSF = async (
  memberId: string,
  newUnit: string,
  adminUid: string,
  adminName: string
): Promise<Member> => {
  return await updateMember(
    memberId,
    { unit: (newUnit || '').trim() },
    adminUid,
    adminName
  );
};

/**
 * Verify if a member was registered by a specific administrator.
 * Prioritizes exact UID and email matching before exact display name matching
 * so spreadsheet imports and distinct admins are never double-counted.
 */
export const isMemberRegisteredByAdmin = (
  member: Member,
  admin: { displayName?: string; email?: string; uid?: string; role?: string } | null | undefined
): boolean => {
  if (!admin || !member) return false;

  const admUid = (admin.uid || '').toLowerCase().trim();
  const admEmail = (admin.email || '').toLowerCase().trim();
  const admName = (admin.displayName || '').toLowerCase().trim();

  const creatorUid = (member.createdByUid || '').toLowerCase().trim();
  const creatorEmail = (member.createdByEmail || '').toLowerCase().trim();
  const creator = (member.registeredBy || member.createdBy || '').toLowerCase().trim();

  // 1. Exact immutable UID match (highest accuracy)
  if (creatorUid && admUid) {
    return creatorUid === admUid;
  }

  // 2. Exact immutable email match
  if (creatorEmail && admEmail) {
    return creatorEmail === admEmail;
  }

  if (!creator) return false;

  // 3. Exact match against administrator identity
  if (admUid && creator === admUid) return true;
  if (admEmail && creator === admEmail) return true;
  if (admName && creator === admName) return true;

  // 4. Legacy baseline imports ("Spreadsheet Import") belong strictly to Super Admin custody (avoid double-counting regular admins)
  const isSuperAdmin = admin.role === 'super_admin' || admEmail === 'lukejirehcane@gmail.com';
  if (
    creator === 'spreadsheet import' ||
    creator === 'import' ||
    creator === 'form'
  ) {
    return isSuperAdmin;
  }

  // 5. Legacy Luke records authored under slightly different casing/title ("Luke Jireh Cane" vs "LUKE CANE")
  if (
    (admEmail === 'lukejirehcane@gmail.com' || admName.includes('luke')) &&
    (creator.includes('luke') && creator.includes('cane'))
  ) {
    return true;
  }

  return false;
};



