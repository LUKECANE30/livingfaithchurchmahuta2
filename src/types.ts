export type Gender = 'Male' | 'Female' | 'Other';
export type MembershipStatus = 'Active' | 'Inactive' | 'Probation' | 'Transferred';
export type BaptismStatus = 'Baptized' | 'Not Baptized' | 'In Progress';
export type MaritalStatus = 'Single' | 'Married' | 'Widowed' | 'Divorced';
export type AdminRole = 'super_admin' | 'admin';

export interface Member {
  id: string; // Document ID (often same as memberId)
  memberId: string; // e.g. "GGC-000001"
  fullName: string;
  phoneNumber: string;
  dateOfBirth: string; // YYYY-MM-DD
  gender: Gender;
  email?: string;
  address?: string;
  department?: string;
  unit?: string;
  membershipStatus: MembershipStatus;
  baptismStatus: BaptismStatus;
  maritalStatus?: MaritalStatus;
  dateJoined?: string; // YYYY-MM-DD
  emergencyContact?: string;
  emergencyContactPhone?: string;
  photoURL?: string;
  photoPath?: string;
  notes?: string;
  isDeleted: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  createdAt: string; // ISO string or formatted
  updatedAt: string;
  createdBy?: string;
  registeredBy?: string;
  createdByUid?: string;
  createdByEmail?: string;
  updatedBy?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  branchId?: string;
}

export interface ChurchSettings {
  churchName: string;
  memberIdPrefix: string;
  logoUrl?: string;
  address: string;
  phoneNumber: string;
  email: string;
  motto?: string;
  seniorPastor?: string;
  primaryColor?: string;
  secondaryColor?: string;
  nextSequenceNumber: number;
  departments: string[];
  units: string[];
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  status: 'active' | 'suspended';
  isActive?: boolean;
  photoURL?: string;
  authProvider?: 'google' | 'password' | 'demo';
  createdAt: string;
  lastLogin?: string;
  lastLoginAt?: string;
}

export type AdminProfile = AdminUser;

export type AuditAction = 
  | 'MEMBER_CREATED'
  | 'MEMBER_UPDATED'
  | 'MEMBER_DELETED'
  | 'MEMBER_RESTORED'
  | 'PHOTO_UPLOADED'
  | 'PHOTO_DELETED'
  | 'ADMIN_LOGIN'
  | 'ADMIN_LOGOUT'
  | 'SETTINGS_UPDATED'
  | 'DATA_EXPORTED'
  | 'ADMIN_ROLE_UPDATED'
  | 'CREATE_MEMBER'
  | 'UPDATE_MEMBER'
  | 'DELETE_MEMBER'
  | 'RESTORE_MEMBER'
  | 'HARD_DELETE_MEMBER'
  | 'UPDATE_SETTINGS';

export interface AuditLog {
  id: string;
  action: AuditAction;
  performedBy: string; // email or uid
  performedByName: string;
  performedByEmail?: string;
  targetId?: string;
  targetMemberId?: string;
  targetMemberName?: string;
  targetType?: 'member' | 'settings' | 'auth' | 'admin' | 'export';
  description?: string;
  details?: string | Record<string, unknown>;
  timestamp: string;
}

export interface MemberFilters {
  searchQuery: string;
  gender: string;
  department: string;
  unit: string;
  membershipStatus: string;
  baptismStatus: string;
  maritalStatus: string;
  ageRange: string; // 'all' | '0-17' | '18-35' | '36-50' | '51-65' | '66+'
  sortBy: 'fullName' | 'memberId' | 'dateJoined' | 'dateOfBirth' | 'createdAt';
  sortDirection: 'asc' | 'desc';
}

export interface DuplicateCheckResult {
  hasDuplicate: boolean;
  matches: Member[];
  matchedField?: 'phoneNumber' | 'fullName' | 'email';
}

export type SyncAction =
  | 'CREATE_MEMBER'
  | 'UPDATE_MEMBER'
  | 'DELETE_MEMBER'
  | 'RESTORE_MEMBER'
  | 'HARD_DELETE_MEMBER'
  | 'UPDATE_SETTINGS'
  | 'LOG_AUDIT';

export interface SyncQueueItem {
  id: string;
  action: SyncAction;
  collectionName: 'members' | 'churchSettings' | 'auditLogs';
  docId: string;
  payload: any;
  timestamp: number;
  retryCount: number;
  status: 'pending' | 'syncing' | 'failed' | 'synced';
  description: string;
  lastError?: string;
}

export interface OfflineSyncStatus {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncTime: string | null;
  queue: SyncQueueItem[];
  isSimulatedOffline: boolean;
}
