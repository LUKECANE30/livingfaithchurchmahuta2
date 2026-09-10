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
  removeFromSyncQueue
} from './offlineSyncService';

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
    createdBy: data.createdBy || 'Administrator',
    updatedBy: data.updatedBy || 'Administrator'
  };
};

// Initial starter & imported responses from church registration form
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
  createdAt: new Date(Date.now() - (IMPORTED_RESPONSES.length - idx) * 86400000).toISOString(),
  updatedAt: new Date().toISOString(),
  createdBy: 'Spreadsheet Import',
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
        // Automatic one-time reset of previously auto-assigned WSF units
        if (!hasReset) {
          parsed = parsed.map((m: Partial<Member>) => ({
            ...m,
            unit: '' // Cleared so members and Super Admin can assign manually
          }));
          localStorage.setItem(WSF_RESET_MIGRATION_KEY, 'true');

          // Asynchronously clear in Firestore in background without blocking
          setTimeout(() => {
            parsed.forEach((m: Member) => {
              if (m.id) {
                const docRef = doc(db, MEMBERS_COLLECTION, m.id);
                setDoc(docRef, { unit: '', updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
              }
            });
          }, 500);
        }

        // Automatic purge of removed duplicate IDs
        parsed = parsed.filter((m: Partial<Member>) => {
          const id = (m.memberId || m.id || '').toUpperCase();
          return !KNOWN_REMOVED_DUPLICATE_IDS.includes(id);
        });

        if (!hasDedup) {
          localStorage.setItem(DEDUPLICATION_MIGRATION_KEY, 'true');
          // Asynchronously delete duplicate documents from Firestore if present
          setTimeout(() => {
            KNOWN_REMOVED_DUPLICATE_IDS.forEach((dupId) => {
              try {
                const docRef = doc(db, MEMBERS_COLLECTION, dupId);
                deleteDoc(docRef).catch(() => {});
              } catch {}
            });
          }, 600);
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

  // 2. Immediately trigger an initial active sync with the central server database
  // to fetch any members registered by other administrators right away
  fetchAllMembersFromDatabase().then((res) => {
    if (res.members && res.members.length > 0) {
      callback(res.members);
    }
  }).catch(() => {});

  // 3. Connect to live Central Server SSE stream for instant real-time multi-admin sync
  let eventSource: EventSource | null = null;
  try {
    if (typeof window !== 'undefined' && 'EventSource' in window) {
      eventSource = new EventSource('/api/members/events');
      eventSource.addEventListener('members_updated', () => {
        fetchAllMembersFromDatabase().then((res) => {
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
              const snapTime = new Date(m.updatedAt || m.createdAt || 0).getTime();
              const existTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
              if (snapTime >= existTime) {
                map.set(key, { ...existing, ...m });
              }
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

// Actively query and reconcile all registered members across all administrators
export const fetchAllMembersFromDatabase = async (
  forceSync = false
): Promise<{ members: Member[]; totalCount: number; source: 'database' | 'firestore' | 'cache'; newOrUpdatedCount: number }> => {
  let combinedMembers: Member[] = [];
  let source: 'database' | 'firestore' | 'cache' = 'cache';
  let newOrUpdatedCount = 0;

  // 1. Reconcile with Central Church Database Server (Shared across all admins)
  try {
    const cached = getCachedMembers();
    // Send cached records to the central server so any member registered on this admin's device is saved
    const syncRes = await fetch('/api/members/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ members: cached })
    });

    if (syncRes.ok) {
      const syncData = await syncRes.json();
      if (syncData.success && Array.isArray(syncData.members)) {
        combinedMembers = syncData.members
          .filter((m: any) => !KNOWN_REMOVED_DUPLICATE_IDS.includes((m.memberId || m.id || '').toUpperCase()))
          .map(sanitizeMember);
        source = 'database';
        newOrUpdatedCount = syncData.newOrUpdated || 0;
      }
    } else {
      // Fallback to GET /api/members
      const getRes = await fetch('/api/members');
      if (getRes.ok) {
        const getData = await getRes.json();
        if (getData.success && Array.isArray(getData.members)) {
          combinedMembers = getData.members
            .filter((m: any) => !KNOWN_REMOVED_DUPLICATE_IDS.includes((m.memberId || m.id || '').toUpperCase()))
            .map(sanitizeMember);
          source = 'database';
        }
      }
    }
  } catch (err) {
    console.warn("Central server database query note:", err);
  }

  // 2. Also check Cloud Firestore if online & available and central server returned no records
  if (combinedMembers.length === 0) {
    try {
      const membersRef = collection(db, MEMBERS_COLLECTION);
      const snap = await Promise.race([
        getDocs(membersRef),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500))
      ]);

      if (snap && !snap.empty) {
        const dbMembers: Member[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data() as Partial<Member>;
          dbMembers.push(sanitizeMember({ ...data, id: docSnap.id, memberId: data.memberId || docSnap.id }));
        });

        const existingIds = new Set(combinedMembers.map((m) => (m.memberId || m.id || '').toUpperCase()));
        for (const m of dbMembers) {
          const key = (m.memberId || m.id || '').toUpperCase();
          if (!KNOWN_REMOVED_DUPLICATE_IDS.includes(key) && !existingIds.has(key)) {
            combinedMembers.push(m);
            existingIds.add(key);
            newOrUpdatedCount++;
          }
        }
        source = 'firestore';
      }
    } catch {
      // Cloud Firestore notice handled gracefully
    }
  }

  // 3. If combined members found, merge with local pending changes and update cache
  if (combinedMembers.length > 0) {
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

// Generate next unique Member ID atomically
export const generateNextMemberId = async (): Promise<string> => {
  try {
    const settings = await getChurchSettings();
    const prefix = (settings.memberIdPrefix || 'LFCM').trim().toUpperCase();
    let currentSeq = settings.nextSequenceNumber || 1;

    // Check existing members to avoid duplicate collision
    const existing = getCachedMembers();
    const existingIds = new Set(existing.map((m) => m.memberId.toUpperCase()));

    while (existingIds.has(`${prefix}-${String(currentSeq).padStart(6, '0')}`)) {
      currentSeq++;
    }

    const nextId = `${prefix}-${String(currentSeq).padStart(6, '0')}`;
    // Increment sequence in settings asynchronously in background
    updateChurchSettings({ nextSequenceNumber: currentSeq + 1 }).catch(() => {});
    return nextId;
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

// Create a new member with immediate local update and guaranteed Firestore real-time sync across all Administrator profiles
export const createMember = async (
  memberData: Omit<Member, 'id' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  adminUid: string,
  adminName: string
): Promise<Member> => {
  const docId = memberData.memberId || `LFCM-${String(Date.now()).slice(-6)}`;

  const newMember: Member = sanitizeMember({
    ...memberData,
    id: docId,
    memberId: docId,
    isDeleted: false,
    deletedAt: null,
    deletedBy: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    createdBy: adminName || adminUid || 'Administrator',
    updatedBy: adminName || adminUid || 'Administrator'
  });

  // 1. Update local cache immediately for instant UI feedback (Local store first)
  const cached = getCachedMembers();
  const normalizedId = docId.toUpperCase().trim();
  const filtered = cached.filter((m) => 
    (m.id || '').toUpperCase().trim() !== normalizedId && 
    (m.memberId || '').toUpperCase().trim() !== normalizedId
  );
  const updatedCache = [newMember, ...filtered];
  setCachedMembers(updatedCache);

  // 2. Broadcast to concurrent tabs/windows
  notifyMemberUpdate('CREATED', newMember);

  // 3. Add to offline sync queue (guarantees persistence and sync upon reconnection)
  addToSyncQueue(
    'CREATE_MEMBER',
    'members',
    newMember.id,
    newMember,
    `Registered new member: ${newMember.fullName} (${newMember.memberId})`
  );

  // 4. Send directly to Central Server API with timeout
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    const apiRes = await fetch('/api/members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newMember, adminName: adminName || adminUid }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (apiRes.ok) {
      removeFromSyncQueue(newMember.id);
    }
  } catch (err) {
    console.warn("Central server member registration write note:", err);
  }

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
    adminName,
    'member',
    `Registered new church member: ${newMember.fullName} (${newMember.memberId})`,
    newMember.memberId,
    { department: newMember.department, unit: newMember.unit, registeredBy: adminName }
  ).catch(() => {});

  return newMember;
};

// Update an existing member with immediate local update and guaranteed Firestore sync across all Administrator profiles
export const updateMember = async (
  memberId: string,
  updates: Partial<Member>,
  adminUid: string,
  adminName: string
): Promise<Member> => {
  const cached = getCachedMembers();
  const normalizedTarget = (memberId || '').toUpperCase().trim();
  const existing = cached.find((m) => 
    (m.memberId && m.memberId.toUpperCase().trim() === normalizedTarget) || 
    (m.id && m.id.toUpperCase().trim() === normalizedTarget)
  );

  const merged: Partial<Member> = {
    ...(existing || {}),
    ...updates,
    id: existing?.id || memberId,
    memberId: existing?.memberId || memberId,
    updatedAt: new Date().toISOString(),
    updatedBy: adminName || adminUid || 'Administrator'
  };

  const updatedMember: Member = sanitizeMember(merged);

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

  // Broadcast to concurrent tabs/windows
  notifyMemberUpdate('UPDATED', updatedMember);

  // Add to offline sync queue
  addToSyncQueue(
    'UPDATE_MEMBER',
    'members',
    updatedMember.id,
    updatedMember,
    `Updated profile for: ${updatedMember.fullName} (${updatedMember.memberId})`
  );

  // Send directly to Central Server API with timeout
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    const apiRes = await fetch(`/api/members/${encodeURIComponent(updatedMember.memberId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...updatedMember, adminName: adminName || adminUid }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (apiRes.ok) {
      removeFromSyncQueue(updatedMember.id);
    }
  } catch (err) {
    console.warn("Central server member update note:", err);
  }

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
    adminName,
    'member',
    `Updated profile for member: ${updatedMember.fullName} (${updatedMember.memberId})`,
    updatedMember.memberId,
    updates
  ).catch(() => {});

  return updatedMember;
};

// Soft delete member with instant Firestore propagation
export const softDeleteMember = async (
  memberId: string,
  adminUid: string,
  adminName: string
): Promise<void> => {
  const cached = getCachedMembers();
  const member = cached.find((m) => m.memberId === memberId || m.id === memberId);
  const now = new Date().toISOString();

  const softDeleted: Member = sanitizeMember({
    ...(member || { memberId, id: memberId, fullName: 'Church Member', phoneNumber: '0000000000', dateOfBirth: '2000-01-01' }),
    isDeleted: true,
    deletedAt: now,
    deletedBy: adminName || adminUid,
    updatedAt: now,
    updatedBy: adminName || adminUid
  });

  const updatedCache = cached.map((m) =>
    m.memberId === memberId || m.id === memberId ? softDeleted : m
  );
  setCachedMembers(updatedCache);
  notifyMemberUpdate('DELETED', softDeleted);

  // Add to offline sync queue
  addToSyncQueue(
    'DELETE_MEMBER',
    'members',
    softDeleted.id,
    softDeleted,
    `Soft-deleted member: ${softDeleted.fullName} (${softDeleted.memberId})`
  );

  // Send directly to Central Server API
  try {
    const apiRes = await fetch(`/api/members/${encodeURIComponent(softDeleted.memberId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminName: adminName || adminUid })
    });
    if (apiRes.ok) {
      removeFromSyncQueue(softDeleted.id);
    }
  } catch (err) {
    console.warn("Central server member delete note:", err);
  }

  if (isEffectiveOnline()) {
    const docRef = doc(db, MEMBERS_COLLECTION, softDeleted.id);
    setDoc(docRef, softDeleted, { merge: true }).catch(() => {});
  }

  await logAuditEvent(
    'MEMBER_DELETED',
    adminUid,
    adminName,
    'member',
    `Soft-deleted member record: ${softDeleted.fullName} (${softDeleted.memberId})`,
    softDeleted.memberId
  );
};

// Restore soft-deleted member with instant Firestore propagation
export const restoreMember = async (
  memberId: string,
  adminUid: string,
  adminName: string
): Promise<void> => {
  const cached = getCachedMembers();
  const member = cached.find((m) => m.memberId === memberId || m.id === memberId);
  const now = new Date().toISOString();

  const restored: Member = sanitizeMember({
    ...(member || { memberId, id: memberId, fullName: 'Church Member', phoneNumber: '0000000000', dateOfBirth: '2000-01-01' }),
    isDeleted: false,
    deletedAt: null,
    deletedBy: null,
    updatedAt: now,
    updatedBy: adminName || adminUid
  });

  const updatedCache = cached.map((m) =>
    m.memberId === memberId || m.id === memberId ? restored : m
  );
  setCachedMembers(updatedCache);
  notifyMemberUpdate('UPDATED', restored);

  // Add to offline sync queue
  addToSyncQueue(
    'RESTORE_MEMBER',
    'members',
    restored.id,
    restored,
    `Restored member record: ${restored.fullName} (${restored.memberId})`
  );

  // Send directly to Central Server API
  try {
    const apiRes = await fetch('/api/members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...restored, adminName: adminName || adminUid })
    });
    if (apiRes.ok) {
      removeFromSyncQueue(restored.id);
    }
  } catch {}

  if (isEffectiveOnline()) {
    const docRef = doc(db, MEMBERS_COLLECTION, restored.id);
    setDoc(docRef, restored, { merge: true }).catch(() => {});
  }

  await logAuditEvent(
    'MEMBER_RESTORED',
    adminUid,
    adminName,
    'member',
    `Restored church member record: ${restored.fullName} (${restored.memberId})`,
    restored.memberId
  );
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

  if (member?.photoPath) {
    await deleteMemberPhoto(member.photoPath);
  }

  // Remove from local cache immediately
  const filtered = cached.filter((m) => m.memberId !== memberId && m.id !== memberId);
  setCachedMembers(filtered);
  notifyMemberUpdate('DELETED', member || ({ id: memberId, memberId } as any));

  // Add to offline sync queue
  addToSyncQueue(
    'HARD_DELETE_MEMBER',
    'members',
    memberId,
    null,
    `Permanently removed member: ${member?.fullName || memberId}`
  );

  if (isEffectiveOnline()) {
    const docRef = doc(db, MEMBERS_COLLECTION, memberId);
    deleteDoc(docRef).catch(() => {});
  }

  if (member) {
    await logAuditEvent(
      'MEMBER_DELETED',
      adminUid,
      adminName,
      'member',
      `Permanently removed member: ${member.fullName} (${member.memberId})`,
      member.memberId
    );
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
      headers: { 'Content-Type': 'application/json' },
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
 * Robust helper to verify if a member was registered by a specific administrator,
 * matching displayName, email, UID, or role-based alias.
 */
export const isMemberRegisteredByAdmin = (
  member: Member,
  admin: { displayName?: string; email?: string; uid?: string; role?: string } | null | undefined
): boolean => {
  if (!admin || !member) return false;
  const creator = (member.createdBy || '').toLowerCase().trim();
  if (!creator) return false;

  const admName = (admin.displayName || '').toLowerCase().trim();
  const admEmail = (admin.email || '').toLowerCase().trim();
  const admUid = (admin.uid || '').toLowerCase().trim();

  // Direct string equality or reciprocal inclusions
  if (admName && (creator === admName || creator.includes(admName) || admName.includes(creator))) return true;
  if (admEmail && (creator === admEmail || creator.includes(admEmail) || admEmail.includes(creator))) return true;
  if (admUid && (creator === admUid || creator.includes(admUid))) return true;

  // Super Admin (Luke Jireh Cane) & Lead Administration:
  // Baseline database records authored as "Administrator", "admin", or "Spreadsheet Import"
  // belong to the church registry under the Super Admin / Lead Administration's custody.
  const isSuperAdmin = admin.role === 'super_admin' || admEmail === 'lukejirehcane@gmail.com' || admName.includes('luke');
  const isGeneralChurchAdmin = admName.includes('church administrator') || admEmail.includes('admin@');

  if (isSuperAdmin || isGeneralChurchAdmin) {
    if (
      creator === 'administrator' ||
      creator === 'admin' ||
      creator === 'church admin' ||
      creator.includes('church administrator') ||
      creator.includes('super admin') ||
      creator.includes('luke') ||
      creator.includes('pastor luke') ||
      creator.includes('cane') ||
      creator.includes('spreadsheet') ||
      creator.includes('import') ||
      creator.includes('form')
    ) {
      return true;
    }
  }

  // Deaconess Ruth
  if (admName.includes('ruth') || admEmail.includes('ruth@')) {
    if (creator.includes('ruth')) {
      return true;
    }
  }

  // Sunday School
  if (admName.includes('sunday school') || admEmail.includes('childrenchurch@')) {
    if (creator.includes('sunday school') || creator.includes('children church')) {
      return true;
    }
  }

  return false;
};



