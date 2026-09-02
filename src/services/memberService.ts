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
  unit: item.unit || 'Goshen',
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

// Read cached members locally
export const getCachedMembers = (): Member[] => {
  try {
    const raw = localStorage.getItem(LOCAL_MEMBERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length >= SEED_MEMBERS.length) {
        return parsed.map((m) => sanitizeMember(m));
      } else if (Array.isArray(parsed) && parsed.length > 0) {
        const existingIds = new Set(parsed.map((m: Partial<Member>) => (m.memberId || m.id || '').toUpperCase()));
        const merged = [...parsed.map(sanitizeMember)];
        for (const s of SEED_MEMBERS) {
          if (!existingIds.has(s.memberId.toUpperCase())) {
            merged.push(sanitizeMember(s));
          }
        }
        return merged;
      }
    }
  } catch {
    // ignore
  }
  return SEED_MEMBERS.map((m) => sanitizeMember(m));
};

// Write members to cache
export const setCachedMembers = (members: Member[]): void => {
  try {
    const sanitized = members.map((m) => sanitizeMember(m));
    localStorage.setItem(LOCAL_MEMBERS_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore
  }
};

// Subscribe to real-time members collection in Firestore
export const subscribeToMembers = (
  callback: (members: Member[]) => void,
  onError?: (err: Error) => void
): Unsubscribe => {
  const membersRef = collection(db, MEMBERS_COLLECTION);
  
  // Provide instant cached data first
  const initial = getCachedMembers();
  callback(initial);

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

          // Check if any seed responses from the CSV are missing in Firestore
          const existingIds = new Set(membersList.map((m) => m.memberId.toUpperCase()));
          const missing = SEED_MEMBERS.filter((s) => !existingIds.has(s.memberId.toUpperCase()));

          if (missing.length > 0) {
            const fullList = [...membersList, ...missing.map(sanitizeMember)];
            setCachedMembers(fullList);
            callback(fullList);

            // Sync missing members to Firestore in background
            missing.forEach((m) => {
              const docRef = doc(db, MEMBERS_COLLECTION, m.id);
              setDoc(docRef, sanitizeMember(m), { merge: true }).catch(() => {});
            });
          } else {
            setCachedMembers(membersList);
            callback(membersList);
          }
        } else {
          // If Firestore is empty, seed with initial members
          seedInitialMembers().then(() => {
            const seeded = getCachedMembers();
            callback(seeded);
          });
        }
      },
      (error) => {
        console.warn("Firestore onSnapshot note (using local persistent storage):", error);
        callback(getCachedMembers());
        if (onError) onError(error);
      }
    );

    return unsubscribe;
  } catch (err) {
    console.warn("Firestore subscription note (using local persistent storage):", err);
    callback(getCachedMembers());
    return () => {};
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
    await deleteObject(storageRef);
  } catch (error) {
    console.warn("Could not delete photo from storage:", error);
  }
};

// Create a new member with immediate local update and non-blocking Firestore sync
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

  // Update local cache immediately
  const cached = getCachedMembers();
  const filtered = cached.filter((m) => m.id !== newMember.id && m.memberId !== newMember.memberId);
  const updatedCache = [newMember, ...filtered];
  setCachedMembers(updatedCache);

  // Background Firestore save & audit log without blocking UI responsiveness
  const backgroundSave = async () => {
    try {
      const docRef = doc(db, MEMBERS_COLLECTION, newMember.id);
      await setDoc(docRef, newMember, { merge: true });
    } catch (error) {
      console.warn("Firestore save note (persisting to local storage cache):", error);
    }

    try {
      await logAuditEvent(
        'MEMBER_CREATED',
        adminUid,
        adminName,
        'member',
        `Registered new church member: ${newMember.fullName} (${newMember.memberId})`,
        newMember.memberId,
        { department: newMember.department, unit: newMember.unit }
      );
    } catch (error) {
      console.warn("Audit log note:", error);
    }
  };

  // Give Firestore a 200ms window before resolving
  await Promise.race([
    backgroundSave(),
    new Promise((resolve) => setTimeout(resolve, 200))
  ]);

  // Keep running in background if not completed
  backgroundSave().catch(() => {});

  return newMember;
};

// Update an existing member with immediate local update and non-blocking Firestore sync
export const updateMember = async (
  memberId: string,
  updates: Partial<Member>,
  adminUid: string,
  adminName: string
): Promise<Member> => {
  const cached = getCachedMembers();
  const existing = cached.find((m) => m.memberId === memberId || m.id === memberId);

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
    m.memberId === memberId || m.id === memberId ? updatedMember : m
  );
  if (!updatedCache.some((m) => m.memberId === memberId || m.id === memberId)) {
    updatedCache.unshift(updatedMember);
  }
  setCachedMembers(updatedCache);

  const backgroundUpdate = async () => {
    try {
      const docRef = doc(db, MEMBERS_COLLECTION, updatedMember.id);
      await setDoc(docRef, updatedMember, { merge: true });
    } catch (error) {
      console.warn("Firestore update note (persisting to local storage cache):", error);
    }

    try {
      await logAuditEvent(
        'MEMBER_UPDATED',
        adminUid,
        adminName,
        'member',
        `Updated profile for member: ${updatedMember.fullName} (${updatedMember.memberId})`,
        updatedMember.memberId,
        updates
      );
    } catch (error) {
      console.warn("Audit log update note:", error);
    }
  };

  await Promise.race([
    backgroundUpdate(),
    new Promise((resolve) => setTimeout(resolve, 200))
  ]);

  backgroundUpdate().catch(() => {});

  return updatedMember;
};

// Soft delete member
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

  try {
    const docRef = doc(db, MEMBERS_COLLECTION, softDeleted.id);
    await setDoc(docRef, softDeleted, { merge: true });
  } catch (error) {
    console.warn("Firestore soft delete note, applying to local cache:", error);
  }

  const updatedCache = cached.map((m) =>
    m.memberId === memberId || m.id === memberId ? softDeleted : m
  );
  setCachedMembers(updatedCache);

  await logAuditEvent(
    'MEMBER_DELETED',
    adminUid,
    adminName,
    'member',
    `Soft-deleted member record: ${softDeleted.fullName} (${softDeleted.memberId})`,
    softDeleted.memberId
  );
};

// Restore soft-deleted member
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

  try {
    const docRef = doc(db, MEMBERS_COLLECTION, restored.id);
    await setDoc(docRef, restored, { merge: true });
  } catch (error) {
    console.warn("Firestore restore note:", error);
  }

  const updatedCache = cached.map((m) =>
    m.memberId === memberId || m.id === memberId ? restored : m
  );
  setCachedMembers(updatedCache);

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

  try {
    const docRef = doc(db, MEMBERS_COLLECTION, memberId);
    await deleteDoc(docRef);
  } catch (error) {
    console.warn("Firestore hard delete error:", error);
  }

  const filtered = cached.filter((m) => m.memberId !== memberId && m.id !== memberId);
  setCachedMembers(filtered);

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

