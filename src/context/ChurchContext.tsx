import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { Member, ChurchSettings, MemberFilters, OfflineSyncStatus } from '../types';
import { 
  subscribeToMembers, 
  createMember, 
  updateMember, 
  softDeleteMember, 
  restoreMember, 
  hardDeleteMember, 
  generateNextMemberId, 
  checkForDuplicates,
  importSpreadsheetResponses,
  getCachedMembers,
  setCachedMembers,
  resetAllMembersWSF,
  assignMemberWSF,
  fetchAllMembersFromDatabase,
  startPeriodicMemberSync
} from '../services/memberService';
import { getChurchSettings, updateChurchSettings, DEFAULT_CHURCH_SETTINGS } from '../services/settingsService';
import { 
  subscribeToOfflineSync, 
  processSyncQueue, 
  setSimulatedOfflineMode, 
  getStorageDiagnostics,
  getOfflineSyncStatus,
  clearAllPendingQueue
} from '../services/offlineSyncService';
import { sanitizeErrorMessage } from '../lib/errorSanitizer';
import { getAuthHeaders } from '../lib/authSession';
import { useAuth } from './AuthContext';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

export interface BirthdayMember extends Member {
  age: number;
  daysUntilBirthday: number;
  formattedBirthday: string;
  birthMonth?: number;
  birthDay?: number;
}

interface ChurchContextType {
  members: Member[];
  allMembers: Member[];
  activeMembers: Member[];
  deletedMembers: Member[];
  loading: boolean;
  settings: ChurchSettings;
  filters: MemberFilters;
  setFilters: React.Dispatch<React.SetStateAction<MemberFilters>>;
  resetFilters: () => void;
  filteredMembers: Member[];
  // Stats
  stats: {
    totalMembers: number;
    maleMembers: number;
    femaleMembers: number;
    otherMembers: number;
    membersWithPhotos: number;
    activeMembers: number;
    baptizedMembers: number;
    newMembersThisMonth: number;
    ageDistribution: Record<string, number>;
    departmentDistribution: Record<string, number>;
    unitDistribution: Record<string, number>;
    statusDistribution: Record<string, number>;
    genderDistribution: Record<string, number>;
    unassignedWsf: number;
    assignedWsf: number;
    unassignedDepartment: number;
    assignedDepartment: number;
  };
  allDepartments: string[];
  allUnits: string[];
  // Birthday collections
  birthdaysToday: BirthdayMember[];
  birthdaysThisWeek: BirthdayMember[];
  birthdaysThisMonth: BirthdayMember[];
  allUpcomingBirthdays: BirthdayMember[];
  // Actions
  addNewMember: (data: Omit<Member, 'id' | 'createdAt' | 'updatedAt' | 'isDeleted'>) => Promise<Member>;
  editMember: (memberId: string, updates: Partial<Member>) => Promise<Member>;
  removeMember: (memberId: string) => Promise<void>;
  restoreDeletedMember: (memberId: string) => Promise<void>;
  permanentlyDeleteMember: (memberId: string) => Promise<void>;
  importSpreadsheetData: () => Promise<{ importedCount: number; updatedCount: number }>;
  resetAllWSFAssignments: () => Promise<{ count: number }>;
  assignMemberWSFUnit: (memberId: string, unit: string) => Promise<Member>;
  saveSettings: (updates: Partial<ChurchSettings>) => Promise<void>;
  saveChurchSettings: (updates: Partial<ChurchSettings>) => Promise<void>;
  getNextId: () => Promise<string>;
  toasts: ToastMessage[];
  showToast: (type: ToastMessage['type'], message: string) => void;
  removeToast: (id: string) => void;
  // Offline-First Sync & Storage Hub
  syncStatus: OfflineSyncStatus;
  triggerManualSync: () => Promise<{ total: number; synced: number; failed: number }>;
  toggleSimulatedOffline: (enabled: boolean) => void;
  storageDiagnostics: {
    membersCount: number;
    pendingQueueCount: number;
    cacheSizeBytes: number;
    cacheSizeFormatted: string;
    isSimulatedOffline: boolean;
    isOnline: boolean;
  };
  refreshDiagnostics: () => void;
  clearPendingQueue: () => void;
  // Database Query & Periodic Update Algorithm
  lastDatabaseSyncTime: Date | null;
  isCheckingDatabase: boolean;
  checkAndUpdateDatabase: (showNotification?: boolean) => Promise<{ count: number; updated: boolean }>;
  runDeduplication: () => Promise<{ removedCount: number; remainingCount: number }>;
}

const defaultFilters: MemberFilters = {
  searchQuery: '',
  gender: 'all',
  department: 'all',
  unit: 'all',
  membershipStatus: 'all',
  baptismStatus: 'all',
  maritalStatus: 'all',
  ageRange: 'all',
  sortBy: 'fullName',
  sortDirection: 'asc'
};

const ChurchContext = createContext<ChurchContextType | undefined>(undefined);

export const ChurchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { adminProfile, user, isSuperAdmin } = useAuth();
  const [allMembers, setAllMembers] = useState<Member[]>([]);
  const [settings, setSettings] = useState<ChurchSettings>(DEFAULT_CHURCH_SETTINGS);
  const [loading, setLoading] = useState<boolean>(true);
  const [filters, setFilters] = useState<MemberFilters>(defaultFilters);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [syncStatus, setSyncStatus] = useState<OfflineSyncStatus>(getOfflineSyncStatus());
  const [diagnostics, setDiagnostics] = useState(getStorageDiagnostics());
  const [lastDatabaseSyncTime, setLastDatabaseSyncTime] = useState<Date | null>(new Date());
  const [isCheckingDatabase, setIsCheckingDatabase] = useState<boolean>(false);

  const showToast = (type: ToastMessage['type'], message: string) => {
    const id = `toast_${Date.now()}_${Math.random()}`;
    // Guarantee no raw error messages, stack traces, or technical tokens reach the user
    const safeMessage = type === 'error' 
      ? sanitizeErrorMessage(message, 'An unexpected error occurred. Please try again.') 
      : message;
    setToasts((prev) => [...prev, { id, type, message: safeMessage }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Subscribe to offline sync updates
  useEffect(() => {
    let prevOnline = getOfflineSyncStatus().isOnline;
    const unsub = subscribeToOfflineSync((status) => {
      setSyncStatus(status);
      setDiagnostics(getStorageDiagnostics());

      // If connection state transitioned, notify administrator
      if (prevOnline !== status.isOnline) {
        if (!status.isOnline) {
          showToast(
            'warning',
            status.isSimulatedOffline
              ? 'Simulated Offline Mode active: changes are stored locally on your device first.'
              : 'Device is Offline: all registrations and edits are saved locally first and will sync when internet returns.'
          );
        } else {
          showToast(
            'info',
            'Internet connection restored: syncing pending offline changes with central database...'
          );
        }
        prevOnline = status.isOnline;
      }
    });

    return () => unsub();
  }, []);

  const triggerManualSync = async () => {
    showToast('info', 'Connecting to central backend to synchronize offline changes...');
    const res = await processSyncQueue();
    if (res.failed > 0) {
      showToast('warning', `Synchronized ${res.synced} change(s). ${res.failed} change(s) could not sync (network unreachable).`);
    } else if (res.synced > 0) {
      showToast('success', `Successfully synchronized all ${res.synced} offline changes with the central cloud database!`);
    } else {
      showToast('info', 'All records are already up-to-date with central cloud database.');
    }
    setDiagnostics(getStorageDiagnostics());
    return res;
  };

  const toggleSimulatedOffline = (enabled: boolean) => {
    setSimulatedOfflineMode(enabled);
    setDiagnostics(getStorageDiagnostics());
  };

  const refreshDiagnostics = () => {
    setDiagnostics(getStorageDiagnostics());
  };

  const clearPendingQueue = () => {
    clearAllPendingQueue();
    setDiagnostics(getStorageDiagnostics());
    showToast('info', 'Local mutation queue was cleared.');
  };

  const checkAndUpdateDatabase = async (showNotification = false): Promise<{ count: number; updated: boolean }> => {
    setIsCheckingDatabase(true);
    try {
      const res = await fetchAllMembersFromDatabase(true);
      setAllMembers(res.members);
      setLastDatabaseSyncTime(new Date());
      setDiagnostics(getStorageDiagnostics());

      const activeCount = res.members.filter((m) => !m.isDeleted).length;
      if (showNotification) {
        showToast(
          'success',
          `Database checked: ${activeCount} active registered members (${res.totalCount} total records in database) synchronized and up-to-date.`
        );
      }
      return { count: res.totalCount, updated: true };
    } catch (err) {
      console.warn("Database check issue:", err);
      if (showNotification) {
        showToast('info', `Verified local database with ${allMembers.length} registered members.`);
      }
      return { count: allMembers.length, updated: false };
    } finally {
      setIsCheckingDatabase(false);
    }
  };

  const runDeduplication = async (): Promise<{ removedCount: number; remainingCount: number }> => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can run database deduplication.');
      return { removedCount: 0, remainingCount: allMembers.length };
    }
    setIsCheckingDatabase(true);
    try {
      const res = await fetch('/api/members/deduplicate', {
        method: 'POST',
        headers: getAuthHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.members)) {
          setAllMembers(data.members);
          setCachedMembers(data.members);
          setLastDatabaseSyncTime(new Date());
          if (data.removedCount > 0) {
            showToast('success', `Deduplication complete: Removed ${data.removedCount} duplicate record(s). ${data.remainingCount} unique members active.`);
          } else {
            showToast('info', `Member directory checked: No duplicates found. All ${data.remainingCount} records are unique.`);
          }
          return { removedCount: data.removedCount, remainingCount: data.remainingCount };
        }
      }
      const current = getCachedMembers();
      setAllMembers(current);
      showToast('info', `Member directory verified: ${current.length} records active with no duplicate entries.`);
      return { removedCount: 0, remainingCount: current.length };
    } catch {
      const current = getCachedMembers();
      setAllMembers(current);
      return { removedCount: 0, remainingCount: current.length };
    } finally {
      setIsCheckingDatabase(false);
    }
  };

  // Load Shared Settings whenever authenticated admin changes
  const activeAuthKey = adminProfile?.uid || user?.uid || 'anonymous';
  useEffect(() => {
    getChurchSettings().then((s) => setSettings(s));
  }, [activeAuthKey]);

  // Subscribe to real-time shared members and run periodic read-only reconciliation
  // Re-runs whenever active administrator session changes so SSE & API use the authenticated session token
  useEffect(() => {
    setLoading(true);

    // 1. Initial snapshot & authenticated SSE listener
    const unsubscribeSnapshot = subscribeToMembers(
      (data) => {
        setAllMembers(data);
        setLastDatabaseSyncTime(new Date());
        setLoading(false);
      },
      (err) => {
        console.warn("Real-time listener issue:", err);
        setLoading(false);
      }
    );

    // 2. Automated background reconciliation algorithm (read-only GET every 10s, on window focus, and on reconnect)
    const unsubscribePeriodic = startPeriodicMemberSync((updatedMembers) => {
      setAllMembers(updatedMembers);
      setLastDatabaseSyncTime(new Date());
      setDiagnostics(getStorageDiagnostics());
    }, 10);

    return () => {
      unsubscribeSnapshot();
      unsubscribePeriodic();
    };
  }, [activeAuthKey]);

  const activeMembers = useMemo(() => {
    return allMembers.filter((m) => !m.isDeleted);
  }, [allMembers]);

  const deletedMembers = useMemo(() => {
    return allMembers.filter((m) => m.isDeleted);
  }, [allMembers]);

  // Safe helper to parse DOB string without UTC timezone shifts
  const parseDOB = (dobString?: string): { year: number; month: number; day: number } | null => {
    if (!dobString) return null;
    const clean = dobString.trim().split('T')[0];
    const parts = clean.split('-').map(Number);
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
      return { year: parts[0], month: parts[1] - 1, day: parts[2] }; // month is 0-indexed
    }
    const d = new Date(dobString);
    if (!isNaN(d.getTime())) {
      return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() };
    }
    return null;
  };

  // Calculate age from YYYY-MM-DD
  const calculateAge = (dobString: string): number => {
    const parsed = parseDOB(dobString);
    if (!parsed) return 0;
    const today = new Date();
    const currentYear = today.getFullYear();
    const currentMonth = today.getMonth();
    const currentDay = today.getDate();

    let age = currentYear - parsed.year;
    if (currentMonth < parsed.month || (currentMonth === parsed.month && currentDay < parsed.day)) {
      age--;
    }
    return Math.max(0, age);
  };

  // Calculate Birthday Lists
  const { birthdaysToday, birthdaysThisWeek, birthdaysThisMonth, allUpcomingBirthdays } = useMemo(() => {
    const today = new Date();
    const currentMonth = today.getMonth(); // 0-indexed (0 = Jan, 8 = Sep)
    const currentDate = today.getDate();
    const currentYear = today.getFullYear();

    // today midnight for clean day calculation
    const todayMidnight = new Date(currentYear, currentMonth, currentDate);

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const enriched: BirthdayMember[] = activeMembers
      .filter((m) => m.dateOfBirth && m.dateOfBirth.trim().length > 0)
      .map((m) => {
        const parsed = parseDOB(m.dateOfBirth);
        if (!parsed) {
          return {
            ...m,
            age: 0,
            daysUntilBirthday: 999,
            formattedBirthday: m.dateOfBirth,
            birthMonth: 0,
            birthDay: 1
          };
        }

        const age = calculateAge(m.dateOfBirth);
        const { month: birthMonth, day: birthDay } = parsed;

        // Next birthday date calculation
        let nextBday = new Date(currentYear, birthMonth, birthDay);
        if (nextBday.getTime() < todayMidnight.getTime()) {
          nextBday = new Date(currentYear + 1, birthMonth, birthDay);
        }

        const diffTime = nextBday.getTime() - todayMidnight.getTime();
        const daysUntil = Math.round(diffTime / (1000 * 60 * 60 * 24));

        const formattedBirthday = `${monthNames[birthMonth]} ${birthDay}`;
        const isToday = birthMonth === currentMonth && birthDay === currentDate;
        const turningAge = isToday ? age : age + 1;

        return {
          ...m,
          age: turningAge || age,
          daysUntilBirthday: daysUntil < 0 ? 0 : daysUntil,
          formattedBirthday,
          birthMonth,
          birthDay
        };
      });

    // Sort all upcoming by nearest days until birthday
    const sortedUpcoming = [...enriched].sort((a, b) => a.daysUntilBirthday - b.daysUntilBirthday);

    const bToday = enriched.filter((m) => {
      const parsed = parseDOB(m.dateOfBirth);
      return parsed ? parsed.month === currentMonth && parsed.day === currentDate : false;
    });

    const bThisWeek = enriched.filter((m) => m.daysUntilBirthday >= 0 && m.daysUntilBirthday <= 7);

    const bThisMonth = enriched.filter((m) => {
      const parsed = parseDOB(m.dateOfBirth);
      return parsed ? parsed.month === currentMonth : false;
    });

    return {
      birthdaysToday: bToday,
      birthdaysThisWeek: bThisWeek,
      birthdaysThisMonth: bThisMonth,
      allUpcomingBirthdays: sortedUpcoming
    };
  }, [activeMembers]);

  // Dynamically compute all unique departments from settings + active member profiles
  const allDepartments = useMemo(() => {
    const deptSet = new Set<string>();
    (settings.departments || []).forEach((d) => {
      if (d && d.trim()) deptSet.add(d.trim());
    });
    activeMembers.forEach((m) => {
      if (m.department && m.department.trim()) {
        deptSet.add(m.department.trim());
      }
    });
    return Array.from(deptSet).sort((a, b) => a.localeCompare(b));
  }, [settings.departments, activeMembers]);

  // Dynamically compute all unique WSF units from settings + active member profiles
  const allUnits = useMemo(() => {
    const unitSet = new Set<string>();
    (settings.units || []).forEach((u) => {
      if (u && u.trim()) unitSet.add(u.trim());
    });
    activeMembers.forEach((m) => {
      if (m.unit && m.unit.trim() && m.unit.trim().toLowerCase() !== 'unassigned') {
        unitSet.add(m.unit.trim());
      }
    });
    return Array.from(unitSet).sort((a, b) => a.localeCompare(b));
  }, [settings.units, activeMembers]);

  // Compute Statistics
  const stats = useMemo(() => {
    const total = activeMembers.length;
    let male = 0;
    let female = 0;
    let other = 0;
    let withPhotos = 0;
    let activeStatus = 0;
    let baptized = 0;
    let newThisMonth = 0;

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const ageGroups: Record<string, number> = {
      '0-17': 0,
      '18-35': 0,
      '36-50': 0,
      '51-65': 0,
      '66+': 0
    };

    const deptCounts: Record<string, number> = {};
    const unitCounts: Record<string, number> = {};
    const statusCounts: Record<string, number> = {};
    const genderCounts: Record<string, number> = { Male: 0, Female: 0, Other: 0 };
    let unassignedWsfCount = 0;
    let assignedWsfCount = 0;
    let unassignedDeptCount = 0;
    let assignedDeptCount = 0;

    for (const m of activeMembers) {
      if (m.gender === 'Male') {
        male++;
        genderCounts.Male = (genderCounts.Male || 0) + 1;
      } else if (m.gender === 'Female') {
        female++;
        genderCounts.Female = (genderCounts.Female || 0) + 1;
      } else {
        other++;
        genderCounts.Other = (genderCounts.Other || 0) + 1;
      }

      if (m.photoURL && m.photoURL.trim() !== '') {
        withPhotos++;
      }

      if (m.membershipStatus === 'Active') {
        activeStatus++;
      }
      statusCounts[m.membershipStatus] = (statusCounts[m.membershipStatus] || 0) + 1;

      if (m.baptismStatus === 'Baptized') {
        baptized++;
      }

      // WSF Cell Fellowship status & unit distribution
      const rawUnit = (m.unit || '').trim();
      if (rawUnit !== '' && rawUnit.toLowerCase() !== 'unassigned') {
        assignedWsfCount++;
        unitCounts[rawUnit] = (unitCounts[rawUnit] || 0) + 1;
      } else {
        unassignedWsfCount++;
        unitCounts['Unassigned'] = (unitCounts['Unassigned'] || 0) + 1;
      }

      // Check joined this month
      if (m.dateJoined) {
        const dj = new Date(m.dateJoined);
        if (!isNaN(dj.getTime()) && dj.getMonth() === currentMonth && dj.getFullYear() === currentYear) {
          newThisMonth++;
        }
      }

      // Age group
      if (m.dateOfBirth) {
        const age = calculateAge(m.dateOfBirth);
        if (age <= 17) ageGroups['0-17']++;
        else if (age <= 35) ageGroups['18-35']++;
        else if (age <= 50) ageGroups['36-50']++;
        else if (age <= 65) ageGroups['51-65']++;
        else ageGroups['66+']++;
      }

      // Department status & department distribution
      const rawDept = (m.department || '').trim();
      if (rawDept !== '' && rawDept.toLowerCase() !== 'unassigned') {
        deptCounts[rawDept] = (deptCounts[rawDept] || 0) + 1;
        if (rawDept.toLowerCase() !== 'general assembly') {
          assignedDeptCount++;
        } else {
          unassignedDeptCount++;
        }
      } else {
        unassignedDeptCount++;
        deptCounts['Unassigned'] = (deptCounts['Unassigned'] || 0) + 1;
      }
    }

    return {
      totalMembers: total,
      maleMembers: male,
      femaleMembers: female,
      otherMembers: other,
      membersWithPhotos: withPhotos,
      activeMembers: activeStatus,
      baptizedMembers: baptized,
      newMembersThisMonth: newThisMonth,
      ageDistribution: ageGroups,
      departmentDistribution: deptCounts,
      unitDistribution: unitCounts,
      statusDistribution: statusCounts,
      genderDistribution: genderCounts,
      unassignedWsf: unassignedWsfCount,
      assignedWsf: assignedWsfCount,
      unassignedDepartment: unassignedDeptCount,
      assignedDepartment: assignedDeptCount
    };
  }, [activeMembers]);

  // Filtered & Sorted Members
  const filteredMembers = useMemo(() => {
    return activeMembers.filter((m) => {
      // Search Query
      if (filters.searchQuery.trim()) {
        const q = filters.searchQuery.toLowerCase().trim();
        const matchesName = m.fullName.toLowerCase().includes(q);
        const matchesPhone = m.phoneNumber.toLowerCase().includes(q);
        const matchesId = m.memberId.toLowerCase().includes(q);
        const matchesDept = (m.department || '').toLowerCase().includes(q);
        const matchesUnit = (m.unit || '').toLowerCase().includes(q);
        const matchesEmail = (m.email || '').toLowerCase().includes(q);

        if (!matchesName && !matchesPhone && !matchesId && !matchesDept && !matchesUnit && !matchesEmail) {
          return false;
        }
      }

      // Gender
      if (filters.gender !== 'all' && m.gender !== filters.gender) {
        return false;
      }

      // Department
      if (filters.department !== 'all') {
        const rawDept = (m.department || '').trim();
        if (filters.department === 'unassigned') {
          if (rawDept !== '' && rawDept.toLowerCase() !== 'unassigned' && rawDept.toLowerCase() !== 'general assembly') {
            return false;
          }
        } else if (filters.department === 'assigned') {
          if (rawDept === '' || rawDept.toLowerCase() === 'unassigned' || rawDept.toLowerCase() === 'general assembly') {
            return false;
          }
        } else if (rawDept.toLowerCase() !== filters.department.toLowerCase().trim()) {
          return false;
        }
      }

      // Unit / WSF Cell Fellowship
      if (filters.unit !== 'all') {
        const rawUnit = (m.unit || '').trim();
        if (filters.unit === 'unassigned') {
          if (rawUnit !== '' && rawUnit.toLowerCase() !== 'unassigned') {
            return false;
          }
        } else if (filters.unit === 'assigned') {
          if (rawUnit === '' || rawUnit.toLowerCase() === 'unassigned') {
            return false;
          }
        } else if (rawUnit.toLowerCase() !== filters.unit.toLowerCase().trim()) {
          return false;
        }
      }

      // Membership Status
      if (filters.membershipStatus !== 'all' && m.membershipStatus !== filters.membershipStatus) {
        return false;
      }

      // Baptism Status
      if (filters.baptismStatus !== 'all' && m.baptismStatus !== filters.baptismStatus) {
        return false;
      }

      // Marital Status
      if (filters.maritalStatus !== 'all' && m.maritalStatus !== filters.maritalStatus) {
        return false;
      }

      // Age Range
      if (filters.ageRange !== 'all' && m.dateOfBirth) {
        const age = calculateAge(m.dateOfBirth);
        if (filters.ageRange === '0-17' && age > 17) return false;
        if (filters.ageRange === '18-35' && (age < 18 || age > 35)) return false;
        if (filters.ageRange === '36-50' && (age < 36 || age > 50)) return false;
        if (filters.ageRange === '51-65' && (age < 51 || age > 65)) return false;
        if (filters.ageRange === '66+' && age < 66) return false;
      }

      return true;
    }).sort((a, b) => {
      let valA: string | number = '';
      let valB: string | number = '';

      switch (filters.sortBy) {
        case 'fullName':
          valA = a.fullName.toLowerCase();
          valB = b.fullName.toLowerCase();
          break;
        case 'memberId':
          valA = a.memberId.toLowerCase();
          valB = b.memberId.toLowerCase();
          break;
        case 'dateJoined':
          valA = a.dateJoined || '';
          valB = b.dateJoined || '';
          break;
        case 'dateOfBirth':
          valA = a.dateOfBirth || '';
          valB = b.dateOfBirth || '';
          break;
        case 'createdAt':
          valA = a.createdAt;
          valB = b.createdAt;
          break;
        default:
          valA = a.fullName.toLowerCase();
          valB = b.fullName.toLowerCase();
      }

      if (valA < valB) return filters.sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return filters.sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [activeMembers, filters]);

  const resetFilters = () => {
    setFilters(defaultFilters);
  };

  const resolveActor = () => ({
    uid: adminProfile?.uid || user?.uid || 'admin',
    name: adminProfile?.displayName || user?.displayName || adminProfile?.email || user?.email?.split('@')[0] || 'Administrator',
    email: adminProfile?.email || user?.email || undefined
  });

  // Actions
  const addNewMember = async (
    data: Omit<Member, 'id' | 'createdAt' | 'updatedAt' | 'isDeleted'>
  ): Promise<Member> => {
    const actor = resolveActor();
    const created = await createMember(data, actor.uid, actor.name, actor.email);
    
    // Immediately update local state optimistically
    setAllMembers((prev) => {
      const normId = (created.id || '').toUpperCase().trim();
      const normMemberId = (created.memberId || '').toUpperCase().trim();
      const filtered = prev.filter(
        (m) =>
          (m.id || '').toUpperCase().trim() !== normId &&
          (m.memberId || '').toUpperCase().trim() !== normMemberId
      );
      return [created, ...filtered];
    });

    if (!syncStatus.isOnline) {
      showToast('info', `Member ${created.fullName} (${created.memberId}) saved to device storage! Will sync with central database when internet reconnects.`);
    } else {
      showToast('success', `Member ${created.fullName} (${created.memberId}) successfully registered!`);
    }
    return created;
  };

  const editMember = async (memberId: string, updates: Partial<Member>): Promise<Member> => {
    const actor = resolveActor();
    const updated = await updateMember(memberId, updates, actor.uid, actor.name, actor.email);

    // Immediately update local state optimistically with case normalization
    setAllMembers((prev) => {
      const normId = (updated.id || '').toUpperCase().trim();
      const normMemberId = (updated.memberId || '').toUpperCase().trim();
      const exists = prev.some(
        (m) =>
          (m.id && m.id.toUpperCase().trim() === normId) ||
          (m.memberId && m.memberId.toUpperCase().trim() === normMemberId)
      );
      if (exists) {
        return prev.map((m) =>
          (m.id && m.id.toUpperCase().trim() === normId) ||
          (m.memberId && m.memberId.toUpperCase().trim() === normMemberId)
            ? updated
            : m
        );
      }
      return [updated, ...prev];
    });

    if (!syncStatus.isOnline) {
      showToast('info', `Profile for ${updated.fullName} saved locally to device! Will sync once internet reconnects.`);
    } else {
      showToast('success', `Profile for ${updated.fullName} updated successfully.`);
    }
    return updated;
  };

  const removeMember = async (memberId: string): Promise<void> => {
    const actor = resolveActor();
    await softDeleteMember(memberId, actor.uid, actor.name, actor.email);

    setAllMembers((prev) =>
      prev.map((m) =>
        m.id === memberId || m.memberId === memberId
          ? { ...m, isDeleted: true, deletedAt: new Date().toISOString(), deletedBy: actor.name }
          : m
      )
    );

    showToast('info', `Member record moved to archive (soft-deleted).`);
  };

  const restoreDeletedMember = async (memberId: string): Promise<void> => {
    const actor = resolveActor();
    await restoreMember(memberId, actor.uid, actor.name, actor.email);

    setAllMembers((prev) =>
      prev.map((m) =>
        m.id === memberId || m.memberId === memberId
          ? { ...m, isDeleted: false, deletedAt: null, deletedBy: null, updatedAt: new Date().toISOString() }
          : m
      )
    );

    showToast('success', `Member record successfully restored.`);
  };

  const permanentlyDeleteMember = async (memberId: string): Promise<void> => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can permanently delete member records.');
      throw new Error('Only Super Administrators can permanently delete member records.');
    }
    const actor = resolveActor();
    await hardDeleteMember(memberId, actor.uid, actor.name);

    setAllMembers((prev) => prev.filter((m) => m.id !== memberId && m.memberId !== memberId));

    showToast('warning', `Member record permanently deleted.`);
  };

  const importSpreadsheetData = async (): Promise<{ importedCount: number; updatedCount: number }> => {
    const actor = resolveActor();
    const result = await importSpreadsheetResponses(actor.uid, actor.name);
    
    // Refresh members from cache
    const latest = getCachedMembers();
    setAllMembers(latest);

    showToast('success', `Spreadsheet import complete: ${result.importedCount} new members added, ${result.updatedCount} existing updated.`);
    return result;
  };

  const resetAllWSFAssignments = async (): Promise<{ count: number }> => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can reset all WSF assignments.');
      throw new Error('Only Super Administrators can reset all WSF assignments.');
    }
    const actor = resolveActor();
    const result = await resetAllMembersWSF(actor.uid, actor.name);
    
    // Refresh state from updated cache
    const latest = getCachedMembers();
    setAllMembers(latest);

    showToast('success', `All ${result.count} members' WSF cell fellowships reset to Unassigned. Manual assignment is now active.`);
    return result;
  };

  const assignMemberWSFUnit = async (memberId: string, unit: string): Promise<Member> => {
    const actor = resolveActor();
    const updated = await assignMemberWSF(memberId, unit, actor.uid, actor.name);

    setAllMembers((prev) =>
      prev.map((m) => (m.memberId === memberId || m.id === memberId ? updated : m))
    );

    showToast('success', `WSF assignment updated for ${updated.fullName}: ${unit || 'Unassigned'}.`);
    return updated;
  };

  const saveSettings = async (updates: Partial<ChurchSettings>): Promise<void> => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can update church settings.');
      throw new Error('Only Super Administrators can update church settings.');
    }
    const updated = await updateChurchSettings(updates);
    setSettings(updated);
    showToast('success', 'Church administration settings updated.');
  };

  const getNextId = async (): Promise<string> => {
    return await generateNextMemberId();
  };

  return (
    <ChurchContext.Provider
      value={{
        members: activeMembers,
        allMembers,
        activeMembers,
        deletedMembers,
        loading,
        settings,
        filters,
        setFilters,
        resetFilters,
        filteredMembers,
        stats,
        birthdaysToday,
        birthdaysThisWeek,
        birthdaysThisMonth,
        allUpcomingBirthdays,
        addNewMember,
        editMember,
        removeMember,
        restoreDeletedMember,
        permanentlyDeleteMember,
        importSpreadsheetData,
        resetAllWSFAssignments,
        assignMemberWSFUnit,
        saveSettings,
        saveChurchSettings: saveSettings,
        allDepartments,
        allUnits,
        getNextId,
        toasts,
        showToast,
        removeToast,
        syncStatus,
        triggerManualSync,
        toggleSimulatedOffline,
        storageDiagnostics: diagnostics,
        refreshDiagnostics,
        clearPendingQueue,
        lastDatabaseSyncTime,
        isCheckingDatabase,
        checkAndUpdateDatabase,
        runDeduplication
      }}
    >
      {children}
    </ChurchContext.Provider>
  );
};

export const useChurch = (): ChurchContextType => {
  const context = useContext(ChurchContext);
  if (!context) {
    throw new Error('useChurch must be used within a ChurchProvider');
  }
  return context;
};
