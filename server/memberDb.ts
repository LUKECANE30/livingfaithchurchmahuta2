import fs from 'fs';
import path from 'path';

export interface ServerMember {
  id: string;
  memberId: string;
  fullName: string;
  phoneNumber: string;
  dateOfBirth: string;
  gender?: string;
  email?: string;
  address?: string;
  department?: string;
  unit?: string;
  membershipStatus?: string;
  baptismStatus?: string;
  maritalStatus?: string;
  dateJoined?: string;
  emergencyContact?: string;
  emergencyContactPhone?: string;
  photoURL?: string;
  photoPath?: string;
  notes?: string;
  isDeleted: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'church_members_db.json');
const SEED_FILE = path.join(DATA_DIR, 'seed_members.json');

// Canonical list of duplicate IDs removed from the system
export const KNOWN_REMOVED_DUPLICATE_IDS = ['LFCM-000045', 'LFCM-000050', 'LFCM-000056'];

// In-memory cache for ultra-fast queries and thread safety
let membersCache: ServerMember[] | null = null;

export const sanitizeServerMember = (item: any): ServerMember => {
  const memId = String(item.memberId || item.id || `LFCM-${String(Date.now()).slice(-6)}`).trim();
  return {
    id: memId,
    memberId: memId,
    fullName: String(item.fullName || '').trim(),
    phoneNumber: String(item.phoneNumber || '').trim(),
    dateOfBirth: String(item.dateOfBirth || ''),
    gender: item.gender || 'Male',
    email: String(item.email || '').trim(),
    address: String(item.address || '').trim(),
    department: String(item.department || '').trim(),
    unit: String(item.unit || '').trim(),
    membershipStatus: item.membershipStatus || 'Active',
    baptismStatus: item.baptismStatus || 'Baptized',
    maritalStatus: item.maritalStatus || 'Single',
    dateJoined: item.dateJoined || '',
    emergencyContact: String(item.emergencyContact || '').trim(),
    emergencyContactPhone: String(item.emergencyContactPhone || '').trim(),
    photoURL: item.photoURL || '',
    photoPath: item.photoPath || '',
    notes: String(item.notes || '').trim(),
    isDeleted: Boolean(item.isDeleted),
    deletedAt: item.deletedAt || null,
    deletedBy: item.deletedBy || null,
    createdAt: item.createdAt || new Date().toISOString(),
    updatedAt: item.updatedAt || new Date().toISOString(),
    createdBy: item.createdBy || 'Administrator',
    updatedBy: item.updatedBy || 'Administrator'
  };
};

const persistMembersToDisk = (list: ServerMember[]): void => {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to write church members to disk:', err);
  }
};

export const initMembersDb = (): ServerMember[] => {
  if (membersCache !== null) {
    return membersCache;
  }

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        membersCache = parsed
          .filter((m: any) => !KNOWN_REMOVED_DUPLICATE_IDS.includes(m.memberId) && !KNOWN_REMOVED_DUPLICATE_IDS.includes(m.id))
          .map(sanitizeServerMember);
        return membersCache;
      }
    }

    // Seed from seed_members.json if DB file is absent or empty
    let seedData: any[] = [];
    if (fs.existsSync(SEED_FILE)) {
      const rawSeed = fs.readFileSync(SEED_FILE, 'utf8');
      seedData = JSON.parse(rawSeed);
    }

    membersCache = seedData
      .filter((m: any) => !KNOWN_REMOVED_DUPLICATE_IDS.includes(m.memberId) && !KNOWN_REMOVED_DUPLICATE_IDS.includes(m.id))
      .map(sanitizeServerMember);
    persistMembersToDisk(membersCache);
    return membersCache;
  } catch (err) {
    console.error('Error initializing member database:', err);
    membersCache = [];
    return membersCache;
  }
};

export const getAllMembers = (): ServerMember[] => {
  return initMembersDb();
};

export const getMemberById = (id: string): ServerMember | undefined => {
  const list = getAllMembers();
  const normalized = id.toLowerCase().trim();
  return list.find((m) => m.id.toLowerCase() === normalized || m.memberId.toLowerCase() === normalized);
};

export const upsertMember = (data: any, adminName?: string): ServerMember => {
  const current = getAllMembers();
  const sanitized = sanitizeServerMember(data);
  if (adminName && !sanitized.createdBy) {
    sanitized.createdBy = adminName;
  }
  if (adminName) {
    sanitized.updatedBy = adminName;
  }
  sanitized.updatedAt = new Date().toISOString();

  const idx = current.findIndex(
    (m) => m.id.toUpperCase() === sanitized.id.toUpperCase() || m.memberId.toUpperCase() === sanitized.memberId.toUpperCase()
  );

  let updatedList: ServerMember[];
  if (idx >= 0) {
    updatedList = [...current];
    updatedList[idx] = {
      ...current[idx],
      ...sanitized,
      createdAt: current[idx].createdAt || sanitized.createdAt
    };
  } else {
    updatedList = [sanitized, ...current];
  }

  membersCache = updatedList;
  persistMembersToDisk(updatedList);
  return sanitized;
};

export const deleteMemberById = (id: string, adminName = 'Administrator'): ServerMember | null => {
  const current = getAllMembers();
  const normalized = id.toUpperCase().trim();
  const idx = current.findIndex(
    (m) => m.id.toUpperCase() === normalized || m.memberId.toUpperCase() === normalized
  );

  if (idx < 0) return null;

  const target = current[idx];
  const updated: ServerMember = {
    ...target,
    isDeleted: true,
    deletedAt: new Date().toISOString(),
    deletedBy: adminName,
    updatedAt: new Date().toISOString(),
    updatedBy: adminName
  };

  const updatedList = [...current];
  updatedList[idx] = updated;
  membersCache = updatedList;
  persistMembersToDisk(updatedList);
  return updated;
};

// Reconcile and synchronize incoming members from any admin client
export const syncMembersBatch = (
  incomingMembers: any[],
  adminName?: string
): { totalCount: number; newOrUpdated: number; members: ServerMember[] } => {
  const current = getAllMembers();
  const map = new Map<string, ServerMember>();

  // Populate existing map, filtering out any known removed duplicate IDs
  for (const m of current) {
    if (!KNOWN_REMOVED_DUPLICATE_IDS.includes(m.memberId.toUpperCase())) {
      map.set(m.memberId.toUpperCase(), m);
    }
  }

  let newOrUpdatedCount = 0;

  for (const raw of incomingMembers) {
    if (!raw || (!raw.memberId && !raw.id)) continue;
    const sanitized = sanitizeServerMember(raw);
    const key = sanitized.memberId.toUpperCase();
    if (KNOWN_REMOVED_DUPLICATE_IDS.includes(key)) {
      continue; // Never re-add removed duplicate records
    }
    const existing = map.get(key);

    if (!existing) {
      map.set(key, sanitized);
      newOrUpdatedCount++;
    } else {
      // Check if client record is newer or has updates
      const clientUpdated = new Date(sanitized.updatedAt || sanitized.createdAt || 0).getTime();
      const serverUpdated = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
      if (clientUpdated > serverUpdated) {
        map.set(key, { ...existing, ...sanitized });
        newOrUpdatedCount++;
      }
    }
  }

  const mergedList = Array.from(map.values());
  membersCache = mergedList;
  persistMembersToDisk(mergedList);

  return {
    totalCount: mergedList.length,
    newOrUpdated: newOrUpdatedCount,
    members: mergedList
  };
};

export const deduplicateMembersServer = (): { removedCount: number; remainingCount: number; members: ServerMember[] } => {
  const current = getAllMembers();
  let removedCount = 0;

  // 1. Filter out known duplicate IDs
  const afterKnownRemoved = current.filter((m) => {
    if (KNOWN_REMOVED_DUPLICATE_IDS.includes(m.memberId.toUpperCase())) {
      removedCount++;
      return false;
    }
    return true;
  });

  // 2. Identify duplicate pairs by normalized name and phone number
  const seen = new Map<string, ServerMember>();
  const deduplicated: ServerMember[] = [];

  for (const member of afterKnownRemoved) {
    const normPhone = (member.phoneNumber || '').replace(/[^0-9]/g, '').slice(-10);
    const normName = member.fullName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const key = normPhone ? `${normName}_${normPhone}` : `${normName}_${member.dateOfBirth}`;

    if (!seen.has(key)) {
      seen.set(key, member);
      deduplicated.push(member);
    } else {
      // Merge best fields (e.g. photo, notes) into existing record
      const existing = seen.get(key)!;
      if (!existing.photoURL && member.photoURL) {
        existing.photoURL = member.photoURL;
      }
      if ((member.notes || '').length > (existing.notes || '').length) {
        existing.notes = member.notes;
      }
      removedCount++;
    }
  }

  membersCache = deduplicated;
  persistMembersToDisk(deduplicated);

  return {
    removedCount,
    remainingCount: deduplicated.length,
    members: deduplicated
  };
};

// Central Server Storage for Church Settings & Audit Logs
const SETTINGS_FILE = path.join(DATA_DIR, 'church_settings.json');
const AUDIT_FILE = path.join(DATA_DIR, 'church_audit_logs.json');
const ADMINS_FILE = path.join(DATA_DIR, 'church_admins.json');

export const getAllAdminsServer = (): Record<string, any>[] => {
  try {
    if (fs.existsSync(ADMINS_FILE)) {
      const raw = fs.readFileSync(ADMINS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn("Could not read server admins file:", err);
  }

  // Default seed administrator
  const defaultAdmins = [
    {
      uid: "super_admin_luke",
      email: "lukejirehcane@gmail.com",
      displayName: "Luke Jireh Cane",
      role: "super_admin",
      status: "active",
      isActive: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      lastLogin: new Date().toISOString(),
      lastLoginAt: new Date().toISOString()
    }
  ];
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(ADMINS_FILE, JSON.stringify(defaultAdmins, null, 2), 'utf-8');
  } catch {}
  return defaultAdmins;
};

export const saveAdminServer = (admin: Record<string, any>): Record<string, any> => {
  try {
    const list = getAllAdminsServer();
    const idx = list.findIndex(
      (a) => (a.uid && admin.uid && a.uid === admin.uid) ||
             (a.email && admin.email && a.email.toLowerCase() === admin.email.toLowerCase())
    );

    const merged = {
      ...(idx >= 0 ? list[idx] : {}),
      ...admin,
      updatedAt: new Date().toISOString()
    };

    if (idx >= 0) {
      list[idx] = merged;
    } else {
      list.push(merged);
    }

    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(ADMINS_FILE, JSON.stringify(list, null, 2), 'utf-8');
    return merged;
  } catch (err) {
    console.warn("Could not save admin on server:", err);
    return admin;
  }
};

export const syncAdminsBatchServer = (incomingAdmins: any[]): Record<string, any>[] => {
  try {
    const current = getAllAdminsServer();
    const map = new Map<string, any>();

    for (const a of current) {
      const key = (a.uid || a.email || '').toLowerCase();
      if (key) map.set(key, a);
    }

    for (const inc of incomingAdmins) {
      if (!inc) continue;
      const key = (inc.uid || inc.email || '').toLowerCase();
      if (!key) continue;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, inc);
      } else {
        map.set(key, { ...existing, ...inc });
      }
    }

    const merged = Array.from(map.values());
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(ADMINS_FILE, JSON.stringify(merged, null, 2), 'utf-8');
    return merged;
  } catch (err) {
    console.warn("Could not batch sync admins on server:", err);
    return getAllAdminsServer();
  }
};

export const deleteAdminServer = (uid: string): boolean => {
  try {
    const list = getAllAdminsServer();
    const filtered = list.filter((a) => a.uid !== uid && a.email?.toLowerCase() !== 'lukejirehcane@gmail.com');
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(ADMINS_FILE, JSON.stringify(filtered, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.warn("Could not delete admin on server:", err);
    return false;
  }
};

export const getChurchSettingsServer = (): Record<string, any> => {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const raw = fs.readFileSync(SETTINGS_FILE, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.warn("Could not read server settings file:", err);
  }
  return {
    churchName: "Living Faith Church (Winners Chapel) Mahuta",
    tagline: "Home of Signs and Wonders",
    address: "Mahuta, Kaduna State, Nigeria",
    primaryColor: "#059669",
    secondaryColor: "#dc2626"
  };
};

export const saveChurchSettingsServer = (settings: Record<string, any>): Record<string, any> => {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const current = getChurchSettingsServer();
    const updated = { ...current, ...settings, updatedAt: new Date().toISOString() };
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(updated, null, 2), 'utf-8');
    return updated;
  } catch (err) {
    console.warn("Could not save server settings file:", err);
    return settings;
  }
};

export const saveAuditLogServer = (log: Record<string, any>): Record<string, any> => {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    let logs: any[] = [];
    if (fs.existsSync(AUDIT_FILE)) {
      try {
        logs = JSON.parse(fs.readFileSync(AUDIT_FILE, 'utf-8'));
      } catch {}
    }
    const entry = {
      id: log.id || `audit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: log.timestamp || new Date().toISOString(),
      ...log
    };
    logs.unshift(entry);
    // Keep last 300 logs
    if (logs.length > 300) logs = logs.slice(0, 300);
    fs.writeFileSync(AUDIT_FILE, JSON.stringify(logs, null, 2), 'utf-8');
    return entry;
  } catch (err) {
    console.warn("Could not save audit log file:", err);
    return log;
  }
};

export const getAuditLogsServer = (maxCount = 100): any[] => {
  try {
    if (fs.existsSync(AUDIT_FILE)) {
      const logs = JSON.parse(fs.readFileSync(AUDIT_FILE, 'utf-8'));
      return Array.isArray(logs) ? logs.slice(0, maxCount) : [];
    }
  } catch {}
  return [];
};
