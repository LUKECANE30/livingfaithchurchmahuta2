import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useChurch } from '../../context/ChurchContext';
import { AdminProfile, AdminRole } from '../../types';
import { 
  listAllAdmins, 
  updateAdminRole, 
  toggleAdminActiveStatus, 
  createNewAdminRecord,
  deleteAdminUser,
  purgeAllTestAdmins,
  isTestAdmin
} from '../../services/adminService';
import {
  ShieldCheck,
  UserPlus,
  Shield,
  CheckCircle2,
  XCircle,
  Mail,
  Calendar,
  Lock,
  Sparkles,
  AlertTriangle,
  Trash2,
  RefreshCw
} from 'lucide-react';

export const AdministratorsView: React.FC = () => {
  const { isSuperAdmin, adminProfile, user } = useAuth();
  const { showToast } = useChurch();

  const [admins, setAdmins] = useState<AdminProfile[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [purging, setPurging] = useState<boolean>(false);

  // New admin form
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [newEmail, setNewEmail] = useState<string>('');
  const [newDisplayName, setNewDisplayName] = useState<string>('');
  const [newRole, setNewRole] = useState<AdminRole>('admin');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const fetchAdmins = async () => {
    setLoading(true);
    try {
      // First ensure any test admins are expunged
      await purgeAllTestAdmins();
      const data = await listAllAdmins();
      // Filter out any test accounts from view
      setAdmins(data.filter((a) => !isTestAdmin(a)));
    } catch (err: unknown) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdmins();
  }, []);

  const handlePurgeTestAccounts = async () => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can purge test accounts.');
      return;
    }
    setPurging(true);
    try {
      const { deletedCount } = await purgeAllTestAdmins();
      showToast('success', `Test administrators purged successfully (${deletedCount} removed).`);
      await fetchAdmins();
    } catch (err) {
      showToast('error', 'Failed to purge test accounts.');
    } finally {
      setPurging(false);
    }
  };

  const handleDeleteAdmin = async (targetUid: string, name: string) => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can delete admin accounts.');
      return;
    }
    if (targetUid === user?.uid || targetUid === adminProfile?.uid) {
      showToast('error', 'You cannot delete your own active administrator account.');
      return;
    }
    if (!confirm(`Are you sure you want to permanently delete administrator "${name}"?`)) {
      return;
    }

    try {
      await deleteAdminUser(targetUid);
      showToast('success', `Administrator "${name}" deleted.`);
      fetchAdmins();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Deletion failed.';
      showToast('error', msg);
    }
  };

  const handleRoleChange = async (targetUid: string, role: AdminRole) => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can change admin roles.');
      return;
    }
    try {
      await updateAdminRole(targetUid, role);
      showToast('success', 'Admin role updated successfully.');
      fetchAdmins();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Role update failed.';
      showToast('error', msg);
    }
  };

  const handleToggleStatus = async (targetUid: string, currentStatus: boolean) => {
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can change account status.');
      return;
    }
    if (targetUid === user?.uid) {
      showToast('error', 'You cannot deactivate your own active account.');
      return;
    }
    try {
      await toggleAdminActiveStatus(targetUid, !currentStatus);
      showToast('success', `Administrator account ${!currentStatus ? 'activated' : 'deactivated'}.`);
      fetchAdmins();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Status change failed.';
      showToast('error', msg);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim() || !newDisplayName.trim()) {
      showToast('error', 'Please enter email and full name.');
      return;
    }
    setIsSubmitting(true);
    try {
      await createNewAdminRecord({
        email: newEmail.trim().toLowerCase(),
        displayName: newDisplayName.trim(),
        role: newRole,
      });
      showToast('success', `Created administrator authorization for ${newEmail.trim()}.`);
      setNewEmail('');
      setNewDisplayName('');
      setShowAddForm(false);
      fetchAdmins();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to authorize admin.';
      showToast('error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div id="administrators-view-page" className="space-y-6 animate-fade-in pb-16 lg:pb-8">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 text-slate-900 shadow-sm border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 text-red-700 text-xs font-extrabold uppercase tracking-wider mb-2 border border-red-200">
            <ShieldCheck className="w-3.5 h-3.5 text-red-600" />
            <span>Role-Based Access Control (RBAC)</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-950 tracking-tight">
            Church Administrators
          </h2>
          <p className="text-sm text-slate-600 max-w-xl font-medium">
            Authorize church staff, associate pastors, and secretariat administrators with granular permissions and Firebase security enforcement.
          </p>
        </div>

        {isSuperAdmin && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={handlePurgeTestAccounts}
              disabled={purging}
              title="Purge all test/demo administrators from Firestore and local cache"
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-3.5 py-2.5 rounded-xl text-xs sm:text-sm flex items-center gap-2 border border-slate-300 transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${purging ? 'animate-spin' : ''}`} />
              <span>{purging ? 'Purging...' : 'Purge Test Accounts'}</span>
            </button>

            <button
              onClick={() => setShowAddForm(!showAddForm)}
              className="bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-md hover:shadow-lg shadow-red-600/25 transition-all shrink-0 tracking-tight active:scale-95"
            >
              <UserPlus className="w-4 h-4" />
              <span>{showAddForm ? 'Cancel' : 'Authorize New Admin'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Add Admin Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateAdmin}
          className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4 animate-fade-in"
        >
          <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
            <Sparkles className="w-4 h-4 text-red-600" />
            <span>Authorize New Church Administrator</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="Pastor / Brother / Sister Name"
                className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-medium focus:outline-none focus:ring-2 focus:ring-red-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="admin@church.org"
                className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-medium focus:outline-none focus:ring-2 focus:ring-red-600"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Role Permission</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as AdminRole)}
                className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-medium focus:outline-none focus:ring-2 focus:ring-red-600"
              >
                <option value="admin">Standard Admin (View, Add, Edit)</option>
                <option value="super_admin">Super Admin (Full Delete & Config)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white text-xs font-bold shadow-md shadow-red-600/20 active:scale-95"
            >
              {isSubmitting ? 'Authorizing...' : 'Save Authorization'}
            </button>
          </div>
        </form>
      )}

      {/* Admin Users Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Administrator</th>
                <th className="py-3.5 px-4">Email</th>
                <th className="py-3.5 px-4">Role Access</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Last Login</th>
                {isSuperAdmin && <th className="py-3.5 px-4 text-right">Permissions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm text-slate-700">
              {admins.map((adm) => {
                const isCurrent = adm.uid === user?.uid || adm.email === adminProfile?.email;
                return (
                  <tr key={adm.uid} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-900 font-bold text-xs flex items-center justify-center">
                          {adm.displayName?.charAt(0).toUpperCase() || 'A'}
                        </div>
                        <div>
                          <p className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span>{adm.displayName}</span>
                            {isCurrent && (
                              <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-bold">
                                You
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4 text-slate-600 font-mono text-xs">
                      {adm.email}
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          adm.role === 'super_admin'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-blue-50 text-blue-800 border border-blue-200'
                        }`}
                      >
                        <Shield className="w-3 h-3" />
                        <span>{adm.role === 'super_admin' ? 'Super Administrator' : 'Standard Admin'}</span>
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium ${
                          adm.isActive !== false
                            ? 'text-emerald-700 bg-emerald-50'
                            : 'text-rose-700 bg-rose-50'
                        }`}
                      >
                        {adm.isActive !== false ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                        <span>{adm.isActive !== false ? 'Active' : 'Disabled'}</span>
                      </span>
                    </td>

                    <td className="py-3 px-4 text-xs text-slate-500">
                      {adm.lastLoginAt ? new Date(adm.lastLoginAt).toLocaleDateString() : 'Never logged in'}
                    </td>

                    {isSuperAdmin && (
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <select
                            value={adm.role}
                            disabled={isCurrent}
                            onChange={(e) => handleRoleChange(adm.uid, e.target.value as AdminRole)}
                            className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-1 font-medium disabled:opacity-50"
                          >
                            <option value="admin">Admin</option>
                            <option value="super_admin">Super Admin</option>
                          </select>

                          <button
                            onClick={() => handleToggleStatus(adm.uid, adm.isActive !== false)}
                            disabled={isCurrent}
                            className={`text-xs px-2 py-1 rounded-lg font-semibold transition-colors disabled:opacity-50 ${
                              adm.isActive !== false
                                ? 'text-rose-600 hover:bg-rose-50'
                                : 'text-emerald-600 hover:bg-emerald-50'
                            }`}
                          >
                            {adm.isActive !== false ? 'Disable' : 'Enable'}
                          </button>

                          <button
                            onClick={() => handleDeleteAdmin(adm.uid, adm.displayName || adm.email)}
                            disabled={isCurrent}
                            title={isCurrent ? "Cannot delete your own active account" : "Delete administrator permanently"}
                            className="text-xs px-2 py-1 rounded-lg font-semibold text-rose-700 hover:bg-rose-100 transition-colors disabled:opacity-30 flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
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
      </div>
    </div>
  );
};
