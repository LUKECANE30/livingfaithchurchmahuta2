import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useChurch } from '../../context/ChurchContext';
import { AdminUser, AdminRole } from '../../types';
import {
  subscribeToAdmins,
  updateAdminRole,
  toggleAdminActiveStatus,
  deleteAdminUser,
  grantAdminAccess,
  purgeAllTestAdmins,
  isTestAdmin
} from '../../services/adminService';
import { ConfirmModal } from '../common/ConfirmModal';
import { sanitizeErrorMessage } from '../../lib/errorSanitizer';
import {
  Shield,
  ShieldCheck,
  Crown,
  Key,
  CheckCircle2,
  XCircle,
  UserPlus,
  Trash2,
  RefreshCw,
  Search,
  Sparkles,
  AlertCircle,
  Mail,
  Calendar,
  Lock,
  ChevronRight
} from 'lucide-react';

interface AdministratorAccessSectionProps {
  currentMemberEmail?: string;
  currentMemberName?: string;
  currentMemberId?: string;
  isMemberProfileView?: boolean;
  highlightAdminUid?: string;
}

export const AdministratorAccessSection: React.FC<AdministratorAccessSectionProps> = ({
  currentMemberEmail,
  currentMemberName,
  currentMemberId,
  isMemberProfileView = false,
  highlightAdminUid
}) => {
  const { isSuperAdmin, adminProfile, user } = useAuth();
  const { showToast, members = [] } = useChurch();

  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'super_admin' | 'admin'>('all');
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);

  // New Admin form state
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [newEmail, setNewEmail] = useState<string>(currentMemberEmail || '');
  const [newName, setNewName] = useState<string>(currentMemberName || '');
  const [newRole, setNewRole] = useState<AdminRole>('admin');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Delete modal state
  const [adminToDelete, setAdminToDelete] = useState<AdminUser | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Subscribe to real-time updates from Firestore
  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeToAdmins((data) => {
      const cleanAdmins = data.filter((a) => !isTestAdmin(a));
      setAdmins(cleanAdmins);
      setLoading(false);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // Check if the current member being viewed is a registered admin
  const matchedMemberAdmin = useMemo(() => {
    if (!currentMemberEmail && !currentMemberName) return null;
    const normalizedEmail = (currentMemberEmail || '').trim().toLowerCase();
    const normalizedName = (currentMemberName || '').trim().toLowerCase();

    return admins.find((a) => {
      if (normalizedEmail && a.email && a.email.toLowerCase() === normalizedEmail) return true;
      if (normalizedName && a.displayName && a.displayName.toLowerCase() === normalizedName) return true;
      return false;
    }) || null;
  }, [admins, currentMemberEmail, currentMemberName]);

  // Total Super Admins count
  const superAdminCount = useMemo(() => {
    return admins.filter((a) => a.role === 'super_admin' && a.isActive !== false).length;
  }, [admins]);

  // Filtered list
  const filteredAdmins = useMemo(() => {
    return admins.filter((a) => {
      const matchesSearch =
        !searchQuery.trim() ||
        (a.displayName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (a.email || '').toLowerCase().includes(searchQuery.toLowerCase());

      const matchesRole =
        roleFilter === 'all' || a.role === roleFilter;

      return matchesSearch && matchesRole;
    });
  }, [admins, searchQuery, roleFilter]);

  // Handle role configuration (Super Admin vs Admin)
  const handleConfigureRole = async (targetUid: string, targetName: string, newRoleSelection: AdminRole) => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can configure administrator roles.');
      return;
    }

    // Safety: check if demoting the sole Super Admin
    if (targetUid === user?.uid && newRoleSelection !== 'super_admin' && superAdminCount <= 1) {
      showToast('error', 'You cannot demote yourself because you are currently the only active Super Administrator.');
      return;
    }

    setUpdatingUid(targetUid);
    try {
      await updateAdminRole(
        targetUid,
        newRoleSelection,
        adminProfile?.displayName || 'Super Admin',
        user?.uid || 'super_admin'
      );
      showToast(
        'success',
        `Configured ${targetName}'s role to ${newRoleSelection === 'super_admin' ? 'Super Administrator' : 'Standard Admin'}. Database updated.`
      );
    } catch (err: unknown) {
      const msg = sanitizeErrorMessage(err, 'Role configuration failed.');
      showToast('error', msg);
    } finally {
      setUpdatingUid(null);
    }
  };

  // Handle Account Status (Enable / Disable)
  const handleToggleStatus = async (targetAdmin: AdminUser) => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can alter administrator account status.');
      return;
    }
    if (targetAdmin.uid === user?.uid) {
      showToast('error', 'You cannot deactivate your own active session account.');
      return;
    }

    const newActive = targetAdmin.isActive === false;
    setUpdatingUid(targetAdmin.uid);
    try {
      await toggleAdminActiveStatus(targetAdmin.uid, newActive);
      showToast(
        'success',
        `Administrator account for ${targetAdmin.displayName} is now ${newActive ? 'Active' : 'Disabled'}.`
      );
    } catch (err: unknown) {
      const msg = sanitizeErrorMessage(err, 'Status update failed.');
      showToast('error', msg);
    } finally {
      setUpdatingUid(null);
    }
  };

  // Handle Delete Admin
  const handleConfirmDelete = async () => {
    if (!adminToDelete) return;
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can delete administrator records.');
      return;
    }
    if (adminToDelete.uid === user?.uid) {
      showToast('error', 'You cannot delete your own active administrator account.');
      return;
    }

    setIsDeleting(true);
    try {
      await deleteAdminUser(adminToDelete.uid);
      showToast('success', `Administrator record for ${adminToDelete.displayName} removed from Database.`);
      setAdminToDelete(null);
    } catch (err: unknown) {
      const msg = sanitizeErrorMessage(err, 'Failed to delete administrator record.');
      showToast('error', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  // Grant Admin Access for Current Profile or New Email
  const handleGrantAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim() || !newName.trim()) {
      showToast('error', 'Email and Name are required to authorize administrator access.');
      return;
    }

    setIsSubmitting(true);
    try {
      await grantAdminAccess({
        email: newEmail.trim().toLowerCase(),
        displayName: newName.trim(),
        role: newRole,
        performedByName: adminProfile?.displayName || 'Super Admin',
        performedByUid: user?.uid || 'super_admin'
      });

      showToast(
        'success',
        `Administrator access granted to ${newName.trim()} (${newEmail.trim()}) as ${newRole === 'super_admin' ? 'Super Administrator' : 'Standard Admin'}.`
      );
      setShowAddModal(false);
      if (!isMemberProfileView) {
        setNewEmail('');
        setNewName('');
      }
    } catch (err: unknown) {
      const msg = sanitizeErrorMessage(err, 'Failed to authorize administrator.');
      showToast('error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div id="administrator-access-container" className="space-y-6">
      {/* 1. Header Banner & Status */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-red-950 text-white p-6 sm:p-7 rounded-2xl shadow-sm border border-slate-700/60 relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-500/20 text-red-300 text-xs font-black uppercase tracking-wider border border-red-400/30">
              <ShieldCheck className="w-3.5 h-3.5 text-red-400" />
              <span>Administrator Access & Role Configuration</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
              <span>Database Administrators</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-700/80 text-slate-200 font-bold border border-slate-600">
                {admins.length} Total
              </span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Super Administrators can inspect all authorized personnel registered in the database, manage access credentials, and configure administrative roles (<strong>Super Admin</strong> or <strong>Standard Admin</strong>) with live backend persistence.
            </p>
          </div>

          {isSuperAdmin && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setNewEmail(currentMemberEmail || '');
                  setNewName(currentMemberName || '');
                  setNewRole('admin');
                  setShowAddModal(true);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-md hover:shadow-lg shadow-red-600/30 transition-all active:scale-95"
              >
                <UserPlus className="w-4 h-4" />
                <span>Authorize New Admin</span>
              </button>
            </div>
          )}
        </div>

        {/* Live Status Indicators */}
        <div className="mt-5 pt-4 border-t border-slate-700/60 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div className="bg-slate-800/60 p-3 rounded-xl border border-slate-700/40">
            <span className="text-slate-400 text-[11px] block font-semibold uppercase">Super Admins</span>
            <span className="text-amber-400 font-black text-base mt-0.5 flex items-center gap-1.5">
              <Crown className="w-4 h-4" />
              <span>{admins.filter((a) => a.role === 'super_admin').length}</span>
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-xl border border-slate-700/40">
            <span className="text-slate-400 text-[11px] block font-semibold uppercase">Standard Admins</span>
            <span className="text-blue-400 font-black text-base mt-0.5 flex items-center gap-1.5">
              <Shield className="w-4 h-4" />
              <span>{admins.filter((a) => a.role !== 'super_admin').length}</span>
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-xl border border-slate-700/40">
            <span className="text-slate-400 text-[11px] block font-semibold uppercase">Active Accounts</span>
            <span className="text-emerald-400 font-black text-base mt-0.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>{admins.filter((a) => a.isActive !== false).length}</span>
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-xl border border-slate-700/40">
            <span className="text-slate-400 text-[11px] block font-semibold uppercase">Members Synced</span>
            <span className="text-white font-black text-base mt-0.5 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>{members.length}</span>
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-xl border border-slate-700/40 col-span-2 sm:col-span-1">
            <span className="text-slate-400 text-[11px] block font-semibold uppercase">Multi-Admin Sync</span>
            <span className="text-emerald-300 font-bold text-xs mt-1 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>100% Real-Time</span>
            </span>
          </div>
        </div>
      </div>

      {/* 2. Highlight for Current Profile (if viewed on Member Profile) */}
      {isMemberProfileView && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Profile Administrator Status
              </p>
              <div className="flex items-center gap-2.5 mt-1">
                {matchedMemberAdmin ? (
                  <>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                        matchedMemberAdmin.role === 'super_admin'
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-blue-100 text-blue-900 border border-blue-300'
                      }`}
                    >
                      {matchedMemberAdmin.role === 'super_admin' ? (
                        <Crown className="w-3.5 h-3.5 text-amber-700" />
                      ) : (
                        <Shield className="w-3.5 h-3.5 text-blue-700" />
                      )}
                      <span>
                        {matchedMemberAdmin.role === 'super_admin' ? 'Super Administrator' : 'Standard Administrator'}
                      </span>
                    </span>
                    <span className="text-xs text-slate-500 font-medium">
                      Registered in Database ({matchedMemberAdmin.email})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                      <Lock className="w-3.5 h-3.5 text-slate-400" />
                      <span>General Congregation Member (No Admin Privileges)</span>
                    </span>
                  </>
                )}
              </div>
            </div>

            {isSuperAdmin && (
              <div className="flex items-center gap-2 shrink-0">
                {matchedMemberAdmin ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 font-medium">Configure Role:</span>
                    <div className="inline-flex rounded-xl border border-slate-200 p-1 bg-slate-50">
                      <button
                        type="button"
                        onClick={() => handleConfigureRole(matchedMemberAdmin.uid, matchedMemberAdmin.displayName, 'admin')}
                        disabled={updatingUid === matchedMemberAdmin.uid || matchedMemberAdmin.role === 'admin'}
                        className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                          matchedMemberAdmin.role === 'admin'
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                        }`}
                      >
                        Admin
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfigureRole(matchedMemberAdmin.uid, matchedMemberAdmin.displayName, 'super_admin')}
                        disabled={updatingUid === matchedMemberAdmin.uid || matchedMemberAdmin.role === 'super_admin'}
                        className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                          matchedMemberAdmin.role === 'super_admin'
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                        }`}
                      >
                        Super Admin
                      </button>
                    </div>
                  </div>
                ) : (
                  currentMemberEmail ? (
                    <button
                      type="button"
                      onClick={() => {
                        setNewEmail(currentMemberEmail);
                        setNewName(currentMemberName || 'Member');
                        setNewRole('admin');
                        setShowAddModal(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
                    >
                      <Key className="w-3.5 h-3.5" />
                      <span>Grant Administrator Access</span>
                    </button>
                  ) : null
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Filter Bar & Search Controls */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by admin name or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium focus:ring-2 focus:ring-red-600 focus:outline-none"
          />
        </div>

        {/* Role Segmented Filter */}
        <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
          <span className="text-xs font-bold text-slate-400 uppercase mr-1 hidden sm:inline">Role Filter:</span>
          <button
            type="button"
            onClick={() => setRoleFilter('all')}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${
              roleFilter === 'all'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All ({admins.length})
          </button>
          <button
            type="button"
            onClick={() => setRoleFilter('super_admin')}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${
              roleFilter === 'super_admin'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
            }`}
          >
            Super Admins ({admins.filter((a) => a.role === 'super_admin').length})
          </button>
          <button
            type="button"
            onClick={() => setRoleFilter('admin')}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${
              roleFilter === 'admin'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-blue-50 text-blue-800 hover:bg-blue-100 border border-blue-200'
            }`}
          >
            Standard Admins ({admins.filter((a) => a.role !== 'super_admin').length})
          </button>
        </div>
      </div>

      {/* 4. Roster Table: All Registered Admins in the Database */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-red-600" />
            <h4 className="text-sm font-bold text-slate-900">
              Registered Database Administrators Roster
            </h4>
          </div>
          <span className="text-xs text-slate-500 font-medium">
            Showing {filteredAdmins.length} of {admins.length} administrators
          </span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400 space-y-3">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-red-600" />
            <p className="text-xs font-bold text-slate-600">Loading registered administrators from Firestore...</p>
          </div>
        ) : filteredAdmins.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-2">
            <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">No administrators match your query</p>
            <p className="text-xs text-slate-400">Try adjusting your search terms or filter selection.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Administrator</th>
                  <th className="py-3.5 px-4">Email</th>
                  <th className="py-3.5 px-4">Current Role</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Registrations</th>
                  <th className="py-3.5 px-4">Last Login</th>
                  {isSuperAdmin && (
                    <th className="py-3.5 px-4 text-right">Configure Role & Permissions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm text-slate-700">
                {filteredAdmins.map((adm) => {
                  const isCurrentSessionUser = adm.uid === user?.uid || adm.email === adminProfile?.email;
                  const isHighlighted = highlightAdminUid === adm.uid || (currentMemberEmail && adm.email.toLowerCase() === currentMemberEmail.toLowerCase());
                  const isBusy = updatingUid === adm.uid;

                  return (
                    <tr
                      key={adm.uid}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isHighlighted ? 'bg-red-50/40 font-semibold' : ''
                      }`}
                    >
                      {/* Name & Photo */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-xl font-black text-xs flex items-center justify-center shrink-0 ${
                              adm.role === 'super_admin'
                                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                : 'bg-blue-100 text-blue-900 border border-blue-200'
                            }`}
                          >
                            {adm.displayName ? adm.displayName.charAt(0).toUpperCase() : 'A'}
                          </div>
                          <div>
                            <p className="font-bold text-slate-900 flex items-center gap-1.5">
                              <span>{adm.displayName || 'Administrator'}</span>
                              {isCurrentSessionUser && (
                                <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.2 rounded font-bold border border-red-200">
                                  You
                                </span>
                              )}
                              {isHighlighted && !isCurrentSessionUser && (
                                <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-bold">
                                  Current Profile
                                </span>
                              )}
                            </p>
                            <span className="text-[10px] text-slate-400 font-mono">
                              UID: {adm.uid.slice(0, 12)}...
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Email */}
                      <td className="py-3 px-4 text-slate-600 font-mono text-xs">
                        <div className="flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{adm.email}</span>
                        </div>
                      </td>

                      {/* Role Badge */}
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                            adm.role === 'super_admin'
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : 'bg-blue-50 text-blue-800 border border-blue-200'
                          }`}
                        >
                          {adm.role === 'super_admin' ? (
                            <Crown className="w-3.5 h-3.5 text-amber-700" />
                          ) : (
                            <Shield className="w-3.5 h-3.5 text-blue-600" />
                          )}
                          <span>{adm.role === 'super_admin' ? 'Super Admin' : 'Admin'}</span>
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                            adm.isActive !== false
                              ? 'text-emerald-700 bg-emerald-50 border border-emerald-200'
                              : 'text-rose-700 bg-rose-50 border border-rose-200'
                          }`}
                        >
                          {adm.isActive !== false ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-rose-600" />
                          )}
                          <span>{adm.isActive !== false ? 'Active' : 'Disabled'}</span>
                        </span>
                      </td>

                      {/* Registrations */}
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 font-bold text-xs text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                          {
                            members.filter((m) => {
                              const creator = (m.createdBy || '').toLowerCase();
                              const admName = (adm.displayName || '').toLowerCase();
                              const admEmail = (adm.email || '').toLowerCase();
                              const admUid = (adm.uid || '').toLowerCase();
                              return (
                                (admName && creator.includes(admName)) ||
                                (admEmail && creator.includes(admEmail)) ||
                                (admUid && creator.includes(admUid))
                              );
                            }).length
                          } records
                        </span>
                      </td>

                      {/* Last Login */}
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {adm.lastLoginAt ? (
                          <span title={new Date(adm.lastLoginAt).toLocaleString()}>
                            {new Date(adm.lastLoginAt).toLocaleDateString()}
                          </span>
                        ) : (
                          <span className="text-slate-400">Never logged in</span>
                        )}
                      </td>

                      {/* Role Configuration Controls (Super Admin Only) */}
                      {isSuperAdmin && (
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {/* Role Switcher Pills */}
                            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                              <button
                                type="button"
                                onClick={() => handleConfigureRole(adm.uid, adm.displayName, 'admin')}
                                disabled={isBusy || adm.role === 'admin'}
                                title="Configure as Standard Admin"
                                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all ${
                                  adm.role === 'admin'
                                    ? 'bg-blue-600 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 disabled:opacity-50'
                                }`}
                              >
                                Admin
                              </button>
                              <button
                                type="button"
                                onClick={() => handleConfigureRole(adm.uid, adm.displayName, 'super_admin')}
                                disabled={isBusy || adm.role === 'super_admin'}
                                title="Configure as Super Admin"
                                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all ${
                                  adm.role === 'super_admin'
                                    ? 'bg-amber-600 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 disabled:opacity-50'
                                }`}
                              >
                                Super Admin
                              </button>
                            </div>

                            {/* Enable/Disable status */}
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(adm)}
                              disabled={isBusy || isCurrentSessionUser}
                              title={
                                isCurrentSessionUser
                                  ? 'Cannot disable your own active account'
                                  : adm.isActive !== false
                                  ? 'Disable account'
                                  : 'Enable account'
                              }
                              className={`text-xs px-2.5 py-1 rounded-lg font-bold border transition-colors disabled:opacity-40 ${
                                adm.isActive !== false
                                  ? 'text-amber-700 bg-amber-50 border-amber-200 hover:bg-amber-100'
                                  : 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              {adm.isActive !== false ? 'Disable' : 'Enable'}
                            </button>

                            {/* Delete record */}
                            <button
                              type="button"
                              onClick={() => setAdminToDelete(adm)}
                              disabled={isBusy || isCurrentSessionUser}
                              title={
                                isCurrentSessionUser
                                  ? 'Cannot delete your own active account'
                                  : 'Delete administrator record from Database'
                              }
                              className="text-xs p-1.5 rounded-lg text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 transition-colors disabled:opacity-30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Authorize New Admin Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-red-100 text-red-600 flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <h4 className="text-base font-bold text-slate-900">Authorize Church Administrator</h4>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleGrantAccess} className="space-y-4 text-xs sm:text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Administrator Full Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Pastor David Emmanuel"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-medium focus:ring-2 focus:ring-red-600 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Administrator Email Address</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="admin@church.org"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-medium focus:ring-2 focus:ring-red-600 focus:outline-none"
                  required
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  When this user logs in with this email (via Google or Password), their profile and permissions will immediately be recognized.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Administrative Role Access</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewRole('admin')}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all ${
                      newRole === 'admin'
                        ? 'border-blue-500 bg-blue-50 text-blue-900 ring-2 ring-blue-500/20'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <Shield className="w-3.5 h-3.5 text-blue-600" />
                      <span>Admin</span>
                    </div>
                    <span className="text-[10px] text-slate-500">Add, Edit, and View church records</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewRole('super_admin')}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all ${
                      newRole === 'super_admin'
                        ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <Crown className="w-3.5 h-3.5 text-amber-600" />
                      <span>Super Admin</span>
                    </div>
                    <span className="text-[10px] text-slate-500">Full system access, Delete & Config</span>
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-md shadow-red-600/30 disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving to Database...' : 'Save Authorization'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!adminToDelete}
        title="Remove Administrator Record"
        message={`Are you sure you want to revoke and delete administrator authorization for ${adminToDelete?.displayName} (${adminToDelete?.email})? This user will no longer be able to log in or access church management tools.`}
        confirmText="Remove Administrator"
        isDestructive={true}
        loading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setAdminToDelete(null)}
      />
    </div>
  );
};
