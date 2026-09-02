import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { AdminUser, AdminRole } from '../types';

const ADMINS_COLLECTION = 'adminUsers';
const LOCAL_ADMINS_KEY = 'church_admins_cache';

/**
 * Checks if an admin entry is a test or legacy mock account
 */
export const isTestAdmin = (admin?: Partial<AdminUser> | null): boolean => {
  if (!admin) return false;
  const uid = (admin.uid || '').toLowerCase();
  const email = (admin.email || '').toLowerCase();
  const name = (admin.displayName || '').toLowerCase();

  return (
    uid.startsWith('demo_') ||
    uid.startsWith('test_') ||
    uid === 'super_admin_lead' ||
    email.includes('gracelandchapel.org') ||
    email.includes('example.com') ||
    email.includes('lead.pastor@') ||
    email.includes('secretary@gracelandchapel.org') ||
    name.includes('pastor david emmanuel') ||
    name.includes('deaconess grace')
  );
};

export const getAdminProfile = async (uid: string): Promise<AdminUser | null> => {
  if (uid.startsWith('demo_') || uid === 'super_admin_lead') {
    return null;
  }

  try {
    const docRef = doc(db, ADMINS_COLLECTION, uid);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as AdminUser;
      if (isTestAdmin(data)) {
        // Asynchronously delete test admin record if found
        deleteDoc(docRef).catch(() => {});
        return null;
      }
      return data;
    }
  } catch (error) {
    console.warn("Could not fetch admin profile from Firestore:", error);
  }

  // Check local cache
  try {
    const raw = localStorage.getItem(LOCAL_ADMINS_KEY);
    if (raw) {
      const admins: AdminUser[] = JSON.parse(raw);
      const match = admins.find((a) => a.uid === uid && !isTestAdmin(a));
      if (match) return match;
    }
  } catch {
    // ignore
  }

  return null;
};

export const findAdminByEmail = async (email: string): Promise<AdminUser | null> => {
  if (!email) return null;
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail.includes('gracelandchapel.org') || normalizedEmail.includes('example.com')) {
    return null;
  }
  
  try {
    const admins = await getAllAdmins();
    const match = admins.find(
      (a) => a.email && a.email.toLowerCase() === normalizedEmail && !isTestAdmin(a)
    );
    if (match) return match;
  } catch (err) {
    console.warn("Error finding admin by email:", err);
  }
  return null;
};

export const getAllAdmins = async (): Promise<AdminUser[]> => {
  try {
    const snap = await getDocs(collection(db, ADMINS_COLLECTION));
    const admins: AdminUser[] = [];
    const testDocIdsToDelete: string[] = [];

    snap.forEach((d) => {
      const data = d.data() as AdminUser;
      if (isTestAdmin(data) || isTestAdmin({ uid: d.id })) {
        testDocIdsToDelete.push(d.id);
      } else {
        admins.push(data);
      }
    });

    // Automatically remove test docs from Firestore
    if (testDocIdsToDelete.length > 0) {
      testDocIdsToDelete.forEach((id) => {
        deleteDoc(doc(db, ADMINS_COLLECTION, id)).catch(() => {});
      });
    }

    localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(admins));
    return admins;
  } catch (error) {
    console.warn("Could not fetch all admins from Firestore, using local cache:", error);
  }

  try {
    const raw = localStorage.getItem(LOCAL_ADMINS_KEY);
    if (raw) {
      const cached: AdminUser[] = JSON.parse(raw);
      const filtered = cached.filter((a) => !isTestAdmin(a));
      if (filtered.length !== cached.length) {
        localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(filtered));
      }
      return filtered;
    }
  } catch {
    // ignore
  }

  return [];
};

export const listAllAdmins = getAllAdmins;

export const deleteAdminUser = async (uid: string): Promise<void> => {
  try {
    await deleteDoc(doc(db, ADMINS_COLLECTION, uid));
  } catch (error) {
    console.warn("Could not delete admin from Firestore:", error);
  }

  try {
    const raw = localStorage.getItem(LOCAL_ADMINS_KEY);
    if (raw) {
      const admins: AdminUser[] = JSON.parse(raw);
      const filtered = admins.filter((a) => a.uid !== uid);
      localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(filtered));
    }
  } catch {
    // ignore
  }
};

export const purgeAllTestAdmins = async (): Promise<{ deletedCount: number }> => {
  let deletedCount = 0;

  // Clear demo storage keys
  try {
    localStorage.removeItem('church_demo_user');
  } catch {}

  // Clean local cache
  try {
    const raw = localStorage.getItem(LOCAL_ADMINS_KEY);
    if (raw) {
      const admins: AdminUser[] = JSON.parse(raw);
      const testAdmins = admins.filter(isTestAdmin);
      deletedCount += testAdmins.length;
      const filtered = admins.filter((a) => !isTestAdmin(a));
      localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(filtered));
    }
  } catch {}

  // Purge test docs from Firestore
  try {
    const snap = await getDocs(collection(db, ADMINS_COLLECTION));
    for (const d of snap.docs) {
      const data = d.data() as AdminUser;
      if (isTestAdmin(data) || isTestAdmin({ uid: d.id })) {
        try {
          await deleteDoc(doc(db, ADMINS_COLLECTION, d.id));
          deletedCount++;
        } catch (err) {
          console.warn(`Could not delete test admin doc ${d.id}:`, err);
        }
      }
    }
  } catch (err) {
    console.warn("Error purging test admins from Firestore:", err);
  }

  return { deletedCount };
};

export const saveAdminUser = async (admin: AdminUser): Promise<void> => {
  if (isTestAdmin(admin)) {
    console.warn("Ignored saving test admin user:", admin.email);
    return;
  }

  try {
    await setDoc(doc(db, ADMINS_COLLECTION, admin.uid), admin, { merge: true });
  } catch (error) {
    console.warn("Could not save admin user to Firestore:", error);
  }

  // Update local cache
  try {
    const admins = await getAllAdmins();
    const index = admins.findIndex((a) => a.uid === admin.uid);
    if (index >= 0) {
      admins[index] = admin;
    } else {
      admins.push(admin);
    }
    const cleanAdmins = admins.filter((a) => !isTestAdmin(a));
    localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(cleanAdmins));
  } catch {
    // ignore
  }
};

export const updateAdminRole = async (uid: string, role: AdminRole): Promise<void> => {
  return updateAdminRoleOrStatus(uid, { role });
};

export const toggleAdminActiveStatus = async (uid: string, isActive: boolean): Promise<void> => {
  return updateAdminRoleOrStatus(uid, { status: isActive ? 'active' : 'suspended', isActive });
};

export const createNewAdminRecord = async (data: {
  email: string;
  displayName: string;
  role: AdminRole;
}): Promise<AdminUser> => {
  const uid = `admin_${Date.now()}`;
  const newAdmin: AdminUser = {
    uid,
    email: data.email,
    displayName: data.displayName,
    role: data.role,
    status: 'active',
    isActive: true,
    createdAt: new Date().toISOString(),
    lastLogin: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
  };

  await saveAdminUser(newAdmin);
  return newAdmin;
};

export const updateAdminRoleOrStatus = async (
  uid: string,
  updates: Partial<Pick<AdminUser, 'role' | 'status' | 'displayName' | 'isActive'>>
): Promise<void> => {
  try {
    await updateDoc(doc(db, ADMINS_COLLECTION, uid), updates);
  } catch (error) {
    console.warn("Could not update admin in Firestore:", error);
  }

  try {
    const admins = await getAllAdmins();
    const index = admins.findIndex((a) => a.uid === uid);
    if (index >= 0) {
      admins[index] = { ...admins[index], ...updates };
      localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(admins));
    }
  } catch {
    // ignore
  }
};
