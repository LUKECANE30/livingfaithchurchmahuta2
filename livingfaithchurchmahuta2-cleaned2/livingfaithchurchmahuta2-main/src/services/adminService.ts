import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  onSnapshot 
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getAuthHeaders, getSessionToken } from '../lib/authSession';
import { AdminUser, AdminRole } from '../types';
import { logAuditEvent } from './auditService';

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

  // Check local cache first
  let cachedMatch: AdminUser | null = null;
  try {
    const raw = localStorage.getItem(LOCAL_ADMINS_KEY);
    if (raw) {
      const admins: AdminUser[] = JSON.parse(raw);
      cachedMatch = admins.find((a) => a.uid === uid && !isTestAdmin(a)) || null;
    }
  } catch {
    // ignore
  }

  try {
    const docRef = doc(db, ADMINS_COLLECTION, uid);
    // Timeout race to prevent 10s hanging if network latency or offline
    const snap = await Promise.race([
      getDoc(docRef),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500))
    ]);

    if (snap && snap.exists()) {
      const data = snap.data() as AdminUser;
      if (isTestAdmin(data)) {
        deleteDoc(docRef).catch(() => {});
        return null;
      }
      return data;
    }
  } catch (error) {
    console.warn("Could not fetch admin profile from Firestore:", error);
  }

  return cachedMatch;
};

export const findAdminByEmail = async (email: string): Promise<AdminUser | null> => {
  if (!email) return null;
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail.includes('gracelandchapel.org') || normalizedEmail.includes('example.com')) {
    return null;
  }

  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, normalizedEmail));
    if (snap.exists()) return snap.data() as AdminUser;
  } catch {
    // not readable yet; fall through to the admin list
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
  let cachedAdmins: AdminUser[] = [];
  try {
    const raw = localStorage.getItem(LOCAL_ADMINS_KEY);
    if (raw) {
      const cached: AdminUser[] = JSON.parse(raw);
      cachedAdmins = cached.filter((a) => !isTestAdmin(a));
    }
  } catch {
    // ignore
  }

  // 1. Fetch from Central Server API (persists across all devices and browsers)
  if (getSessionToken()) {
    try {
      const res = await fetch('/api/admins', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.admins) && data.admins.length > 0) {
          const serverAdmins: AdminUser[] = data.admins.filter((a: AdminUser) => !isTestAdmin(a));
          serverAdmins.sort((a, b) => {
            if (a.role === 'super_admin' && b.role !== 'super_admin') return -1;
            if (a.role !== 'super_admin' && b.role === 'super_admin') return 1;
            return (a.displayName || '').localeCompare(b.displayName || '');
          });
          localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(serverAdmins));
          return serverAdmins;
        }
      }
    } catch (err) {
      console.warn("Central server admins fetch note:", err);
    }
  }

  // 2. Also check Firestore if available
  try {
    const snap = await Promise.race([
      getDocs(collection(db, ADMINS_COLLECTION)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
    ]);

    if (snap) {
      const admins: AdminUser[] = [];
      const testDocIdsToDelete: string[] = [];

      snap.forEach((d) => {
        const data = d.data() as AdminUser;
        if (isTestAdmin(data) || isTestAdmin({ uid: d.id })) {
          testDocIdsToDelete.push(d.id);
        } else {
          admins.push({ ...data, uid: data.uid || d.id });
        }
      });

      // Automatically remove test docs from Firestore
      if (testDocIdsToDelete.length > 0) {
        testDocIdsToDelete.forEach((id) => {
          deleteDoc(doc(db, ADMINS_COLLECTION, id)).catch(() => {});
        });
      }

      if (admins.length > 0) {
        // Sort: Super Admins first, then alphabetically by display name
        admins.sort((a, b) => {
          if (a.role === 'super_admin' && b.role !== 'super_admin') return -1;
          if (a.role !== 'super_admin' && b.role === 'super_admin') return 1;
          return (a.displayName || '').localeCompare(b.displayName || '');
        });

        localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(admins));
        return admins;
      }
    }
  } catch (error) {
    console.warn("Could not fetch all admins from Firestore, using local cache:", error);
  }

  return cachedAdmins;
};

/**
 * Real-time listener for registered database administrators.
 * Returns an unsubscribe function.
 */
export const subscribeToAdmins = (
  callback: (admins: AdminUser[]) => void
): (() => void) => {
  // Initial callback from cache/server
  getAllAdmins().then((list) => {
    if (list && list.length > 0) callback(list);
  }).catch(() => {});

  // Real-time Central Server SSE stream listener
  let sse: EventSource | null = null;
  try {
    const token = getSessionToken();
    if (typeof window !== 'undefined' && 'EventSource' in window && token) {
      sse = new EventSource(`/api/members/events?token=${encodeURIComponent(token)}`);
      sse.addEventListener('admins_updated', () => {
        getAllAdmins().then((list) => {
          if (list && list.length > 0) callback(list);
        }).catch(() => {});
      });
    }
  } catch {}

  // Firestore onSnapshot listener
  let firestoreUnsub: (() => void) | null = null;
  try {
    const colRef = collection(db, ADMINS_COLLECTION);
    firestoreUnsub = onSnapshot(
      colRef,
      (snap) => {
        const admins: AdminUser[] = [];
        snap.forEach((d) => {
          const data = d.data() as AdminUser;
          if (!isTestAdmin(data) && !isTestAdmin({ uid: d.id })) {
            admins.push({ ...data, uid: data.uid || d.id });
          }
        });
        if (admins.length > 0) {
          admins.sort((a, b) => {
            if (a.role === 'super_admin' && b.role !== 'super_admin') return -1;
            if (a.role !== 'super_admin' && b.role === 'super_admin') return 1;
            return (a.displayName || '').localeCompare(b.displayName || '');
          });
          try {
            localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(admins));
          } catch {}
          callback(admins);
        }
      },
      (err) => {
        console.warn("Real-time admin listener note, using central list:", err);
      }
    );
  } catch (e) {
    console.warn("Could not set up realtime admin subscription:", e);
  }

  return () => {
    if (sse) sse.close();
    if (firestoreUnsub) firestoreUnsub();
  };
};

export const deleteAdminUser = async (uid: string): Promise<void> => {
  // 1. Delete from Central Server API (enforces Super Admin RBAC)
  if (getSessionToken()) {
    const res = await fetch(`/api/admins/${encodeURIComponent(uid)}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    if (res.status === 403) {
      throw new Error('Only Super Administrators can delete administrator accounts.');
    }
  }

  try {
    const cachedList: AdminUser[] = JSON.parse(localStorage.getItem(LOCAL_ADMINS_KEY) || '[]');
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, uid));
    const email = (snap.data()?.email || cachedList.find((a) => a.uid === uid)?.email || '').trim().toLowerCase();
    if (email) await deleteDoc(doc(db, ADMINS_COLLECTION, email));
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

  // Purge test docs from Firestore with non-blocking timeout
  try {
    const snap = await Promise.race([
      getDocs(collection(db, ADMINS_COLLECTION)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500))
    ]);

    if (snap) {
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

  // 1. Sync to Central Server API (persists across all devices & sessions)
  if (getSessionToken()) {
    try {
      const res = await fetch('/api/admins', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(admin)
      });
      if (res.status === 403) {
        console.warn("Admin registry write restricted to Super Admin.");
      }
    } catch (err) {
      console.warn("Central server admin write note:", err);
    }
  }

  // 2. Also try Firestore
  try {
    const emailKey = (admin.email || '').trim().toLowerCase();
    // The database rules find added admins by email (their account ID is unknown when they are added)
    if (emailKey) {
      await setDoc(doc(db, ADMINS_COLLECTION, emailKey), admin, { merge: true });
    }
    await setDoc(doc(db, ADMINS_COLLECTION, admin.uid), admin, { merge: true });
  } catch (error) {
    console.warn("Could not save admin user to Firestore:", error);
  }

  // 3. Update local cache
  try {
    const raw = localStorage.getItem(LOCAL_ADMINS_KEY);
    const admins: AdminUser[] = raw ? JSON.parse(raw) : [];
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

export const updateAdminRole = async (
  uid: string, 
  role: AdminRole,
  performedByName?: string,
  performedByUid?: string
): Promise<void> => {
  await updateAdminRoleOrStatus(uid, { role });
  await logAuditEvent(
    'ADMIN_ROLE_UPDATED',
    performedByUid || 'super_admin',
    performedByName || 'Super Admin',
    'admin',
    `Configured administrator role for UID (${uid}) to ${role === 'super_admin' ? 'Super Administrator' : 'Standard Admin'}`,
    uid,
    { newRole: role }
  );
};

export const grantAdminAccess = async (data: {
  email: string;
  displayName: string;
  role: AdminRole;
  performedByName?: string;
  performedByUid?: string;
}): Promise<AdminUser> => {
  const existing = await findAdminByEmail(data.email);
  if (existing) {
    await updateAdminRole(existing.uid, data.role, data.performedByName, data.performedByUid);
    return { ...existing, role: data.role };
  }

  const newAdmin = await createNewAdminRecord({
    email: data.email,
    displayName: data.displayName,
    role: data.role,
  });

  await logAuditEvent(
    'ADMIN_ROLE_UPDATED',
    data.performedByUid || 'super_admin',
    data.performedByName || 'Super Admin',
    'admin',
    `Authorized new church administrator: ${data.displayName} (${data.email}) as ${data.role === 'super_admin' ? 'Super Administrator' : 'Standard Admin'}`,
    newAdmin.uid,
    { email: data.email, role: data.role }
  );

  return newAdmin;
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
  // 1. Persist role/status change to Central Server API (enforces Super Admin RBAC)
  const existingAdmins = await getAllAdmins();
  const target = existingAdmins.find((a) => a.uid === uid);

  if (getSessionToken()) {
    const res = await fetch('/api/admins', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ ...(target || {}), uid, ...updates })
    });
    if (res.status === 403) {
      throw new Error('Only Super Administrators can modify administrator roles or account status.');
    }
  }

  try {
    await updateDoc(doc(db, ADMINS_COLLECTION, uid), updates);
  } catch (error) {
    console.warn("Could not update admin in Firestore:", error);
  }

  try {
    const index = existingAdmins.findIndex((a) => a.uid === uid);
    if (index >= 0) {
      existingAdmins[index] = { ...existingAdmins[index], ...updates };
      localStorage.setItem(LOCAL_ADMINS_KEY, JSON.stringify(existingAdmins));
    }
  } catch {
    // ignore
  }
};

// One-off repair for admins added before email-keyed records existed. Run by the Super Admin.
export const backfillAdminEmailRecords = async (): Promise<void> => {
  for (const admin of await getAllAdmins()) {
    const emailKey = (admin.email || '').trim().toLowerCase();
    if (emailKey) {
      await setDoc(doc(db, ADMINS_COLLECTION, emailKey), admin, { merge: true }).catch(() => {});
    }
  }
};
