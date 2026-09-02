import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { AdminUser, AdminRole } from '../types';

const ADMINS_COLLECTION = 'adminUsers';
const LOCAL_ADMINS_KEY = 'church_admins_cache';

export const getAdminProfile = async (uid: string): Promise<AdminUser | null> => {
  try {
    const docRef = doc(db, ADMINS_COLLECTION, uid);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data() as AdminUser;
    }
  } catch (error) {
    console.warn("Could not fetch admin profile from Firestore:", error);
  }

  // Check local cache
  try {
    const raw = localStorage.getItem(LOCAL_ADMINS_KEY);
    if (raw) {
      const admins: AdminUser[] = JSON.parse(raw);
      const match = admins.find((a) => a.uid === uid);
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
  
  try {
    const admins = await getAllAdmins();
    const match = admins.find((a) => a.email && a.email.toLowerCase() === normalizedEmail);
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
    snap.forEach((d) => {
      admins.push(d.data() as AdminUser);
    });
    if (admins.length > 0) {
      localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(admins));
      return admins;
    }
  } catch (error) {
    console.warn("Could not fetch all admins from Firestore, using local cache:", error);
  }

  try {
    const raw = localStorage.getItem(LOCAL_ADMINS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }

  // Default seed administrator if collection empty
  const defaultAdmin: AdminUser = {
    uid: 'super_admin_lead',
    email: 'lead.pastor@gracelandchapel.org',
    displayName: 'Pastor David Emmanuel',
    role: 'super_admin',
    status: 'active',
    isActive: true,
    createdAt: new Date().toISOString(),
    lastLogin: new Date().toISOString(),
    lastLoginAt: new Date().toISOString()
  };

  return [defaultAdmin];
};

export const listAllAdmins = getAllAdmins;

export const saveAdminUser = async (admin: AdminUser): Promise<void> => {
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
    localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(admins));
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
