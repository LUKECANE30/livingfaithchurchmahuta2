import React, { useState, useMemo, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useChurch } from '../../context/ChurchContext';
import { AdministratorAccessSection } from './AdministratorAccessSection';
import { Member } from '../../types';
import { isMemberRegisteredByAdmin } from '../../services/memberService';
import {
  ShieldCheck,
  Crown,
  Shield,
  X,
  Mail,
  Users,
  Search,
  CheckCircle2,
  Calendar,
  Sparkles,
  ArrowRight,
  UserCheck,
  Building2,
  Layers,
  Clock,
  Radio,
  ExternalLink,
  RefreshCw
} from 'lucide-react';

interface SuperAdminProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToConsole?: () => void;
  onSelectMember?: (member: Member) => void;
  onNavigateMember?: (memberId: string) => void;
}

export const SuperAdminProfileModal: React.FC<SuperAdminProfileModalProps> = ({
  isOpen,
  onClose,
  onNavigateToConsole,
  onSelectMember,
  onNavigateMember,
}) => {
  const { adminProfile, isSuperAdmin, user } = useAuth();
  const { members = [], checkAndUpdateDatabase, isCheckingDatabase, lastDatabaseSyncTime } = useChurch();
  const activeMembers = members;

  const [activeTab, setActiveTab] = useState<'members' | 'admins' | 'details'>('members');
  const [memberFilter, setMemberFilter] = useState<'all' | 'mine' | 'others'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Reconcile with central server when modal opens
  useEffect(() => {
    if (isOpen && checkAndUpdateDatabase) {
      checkAndUpdateDatabase();
    }
  }, [isOpen, checkAndUpdateDatabase]);

  // Calculate registrations by this administrator vs other administrators
  const currentAdminIdentifier = adminProfile?.displayName || adminProfile?.email || adminProfile?.uid || '';
  const currentAdminUid = adminProfile?.uid || user?.uid || '';

  const registeredByThisAdmin = useMemo(() => {
    const adminObj = adminProfile || {
      uid: currentAdminUid,
      displayName: user?.displayName || user?.email?.split('@')[0] || 'Administrator',
      email: user?.email || '',
      role: isSuperAdmin ? ('super_admin' as const) : ('admin' as const)
    };
    return activeMembers.filter((m) => isMemberRegisteredByAdmin(m, adminObj));
  }, [activeMembers, adminProfile, currentAdminUid, user, isSuperAdmin]);

  const registeredByOthers = useMemo(() => {
    return activeMembers.filter((m) => !registeredByThisAdmin.some((myM) => (myM.memberId || myM.id) === (m.memberId || m.id)));
  }, [activeMembers, registeredByThisAdmin]);

  const displayedMembers = useMemo(() => {
    let list = activeMembers;
    if (memberFilter === 'mine') list = registeredByThisAdmin;
    if (memberFilter === 'others') list = registeredByOthers;

    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.memberId.toLowerCase().includes(q) ||
        m.department.toLowerCase().includes(q) ||
        m.unit.toLowerCase().includes(q) ||
        (m.createdBy && m.createdBy.toLowerCase().includes(q))
    );
  }, [memberFilter, registeredByThisAdmin, registeredByOthers, activeMembers, searchQuery]);

  if (!isOpen) return null;

  const handleOpenMember = (member: Member) => {
    if (onSelectMember) {
      onSelectMember(member);
    } else if (onNavigateMember) {
      onNavigateMember(member.id);
    }
    onClose();
  };

  return (
    <div
      id="admin-profile-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-xs overflow-y-auto animate-fade-in"
    >
      <div
        id="admin-profile-modal-container"
        className="bg-white rounded-3xl max-w-5xl w-full border border-slate-200 shadow-2xl max-h-[94vh] flex flex-col overflow-hidden my-auto"
      >
        {/* Header Banner */}
        <div
          className={`relative shrink-0 text-white p-6 sm:p-7 border-b border-slate-700/80 ${
            isSuperAdmin
              ? 'bg-gradient-to-r from-slate-900 via-slate-800 to-red-950'
              : 'bg-gradient-to-r from-slate-900 via-slate-800 to-blue-950'
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div
                className={`w-14 h-14 rounded-2xl border-2 font-black text-2xl flex items-center justify-center shadow-lg shrink-0 ${
                  isSuperAdmin
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-blue-500/20 border-blue-400 text-blue-300'
                }`}
              >
                {adminProfile?.displayName ? adminProfile.displayName.charAt(0).toUpperCase() : 'A'}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                      isSuperAdmin
                        ? 'bg-amber-400/20 text-amber-300 border-amber-400/30'
                        : 'bg-blue-400/20 text-blue-300 border-blue-400/30'
                    }`}
                  >
                    {isSuperAdmin ? <Crown className="w-3 h-3" /> : <Shield className="w-3 h-3" />}
                    <span>{isSuperAdmin ? 'Super Administrator Profile' : 'Church Administrator Profile'}</span>
                  </span>

                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-400/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Real-Time Cloud Sync Active</span>
                  </span>
                </div>

                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  {adminProfile?.displayName || (isSuperAdmin ? 'Super Administrator' : 'Church Administrator')}
                </h3>
                <p className="text-xs text-slate-300 flex flex-wrap items-center gap-2 mt-0.5">
                  <span className="flex items-center gap-1.5">
                    <Mail className="w-3 h-3 text-slate-400" />
                    <span>{adminProfile?.email || user?.email}</span>
                  </span>
                  <span>•</span>
                  <span>{isSuperAdmin ? 'Full System & Security Clearance' : 'Authorized Church Administrator'}</span>
                </p>
              </div>
            </div>

            <button
              id="admin-profile-close-btn"
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 flex items-center justify-center transition-colors shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Real-time Global Sync Guarantee Banner */}
          <div className="mt-5 p-3.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-emerald-400/20 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                <Radio className="w-4 h-4 text-emerald-300 animate-pulse" />
              </div>
              <div className="text-xs">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <span>Universal Administrator Database Synchronization</span>
                </p>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Whenever any Super Administrator or Administrator registers a member, it immediately updates on this profile and all Administrator profiles across the entire church system.
                </p>
              </div>
            </div>
            <div className="shrink-0 flex items-center gap-2">
              <button
                id="admin-modal-check-db-btn"
                type="button"
                onClick={() => checkAndUpdateDatabase(true)}
                disabled={isCheckingDatabase}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 rounded-xl text-xs font-bold transition-all disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isCheckingDatabase ? 'animate-spin' : ''}`} />
                <span>{isCheckingDatabase ? 'Checking DB...' : 'Sync Database'}</span>
              </button>
              <div className="bg-slate-900/80 border border-slate-700 px-3 py-1 rounded-xl text-center">
                <span className="text-[10px] text-slate-400 block font-semibold">Total Synced</span>
                <span className="text-emerald-400 font-black text-sm">{activeMembers.length} Members</span>
              </div>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-2 mt-5 border-b border-slate-700/60 pb-0">
            <button
              id="tab-admin-members"
              type="button"
              onClick={() => setActiveTab('members')}
              className={`px-4 py-2 text-xs font-bold rounded-t-xl transition-all flex items-center gap-2 border-t border-x ${
                activeTab === 'members'
                  ? 'bg-white text-slate-900 border-white shadow-xs'
                  : 'bg-transparent text-slate-300 border-transparent hover:text-white hover:bg-white/5'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Synchronized Members ({activeMembers.length})</span>
            </button>

            <button
              id="tab-admin-roster"
              type="button"
              onClick={() => setActiveTab('admins')}
              className={`px-4 py-2 text-xs font-bold rounded-t-xl transition-all flex items-center gap-2 border-t border-x ${
                activeTab === 'admins'
                  ? 'bg-white text-slate-900 border-white shadow-xs'
                  : 'bg-transparent text-slate-300 border-transparent hover:text-white hover:bg-white/5'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Database Administrators & Roles</span>
            </button>

            <button
              id="tab-admin-details"
              type="button"
              onClick={() => setActiveTab('details')}
              className={`px-4 py-2 text-xs font-bold rounded-t-xl transition-all flex items-center gap-2 border-t border-x ${
                activeTab === 'details'
                  ? 'bg-white text-slate-900 border-white shadow-xs'
                  : 'bg-transparent text-slate-300 border-transparent hover:text-white hover:bg-white/5'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Profile Credentials</span>
            </button>
          </div>
        </div>

        {/* Modal Body Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* TAB 1: MEMBERS SYNCHRONIZED ACROSS ALL ADMINISTRATORS */}
          {activeTab === 'members' && (
            <div className="space-y-5 animate-fade-in">
              {/* Metric Highlights */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setMemberFilter('all')}
                  className={`text-left p-4 rounded-2xl border transition-all ${
                    memberFilter === 'all'
                      ? 'bg-red-50/60 border-red-300 ring-2 ring-red-500/20 shadow-xs'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100/80'
                  }`}
                >
                  <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                    <span>Church Total (All Admins)</span>
                    <Users className="w-4 h-4 text-red-600" />
                  </div>
                  <div className="text-2xl font-black text-slate-900 mt-1">
                    {activeMembers.length}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Live records shared across all admin profiles
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMemberFilter('mine')}
                  className={`text-left p-4 rounded-2xl border transition-all ${
                    memberFilter === 'mine'
                      ? 'bg-blue-50/60 border-blue-300 ring-2 ring-blue-500/20 shadow-xs'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100/80'
                  }`}
                >
                  <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                    <span>Registered by You</span>
                    <UserCheck className="w-4 h-4 text-blue-600" />
                  </div>
                  <div className="text-2xl font-black text-blue-700 mt-1">
                    {registeredByThisAdmin.length}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Members you directly authored or created
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMemberFilter('others')}
                  className={`text-left p-4 rounded-2xl border transition-all ${
                    memberFilter === 'others'
                      ? 'bg-emerald-50/60 border-emerald-300 ring-2 ring-emerald-500/20 shadow-xs'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100/80'
                  }`}
                >
                  <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                    <span>Registered by Other Admins</span>
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-2xl font-black text-emerald-700 mt-1">
                    {registeredByOthers.length}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Automatically synced to your profile view
                  </p>
                </button>
              </div>

              {/* Filtering and Search Controls */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
                <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setMemberFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      memberFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All ({activeMembers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemberFilter('mine')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      memberFilter === 'mine'
                        ? 'bg-white text-blue-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    By You ({registeredByThisAdmin.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemberFilter('others')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      memberFilter === 'others'
                        ? 'bg-white text-emerald-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    By Other Admins ({registeredByOthers.length})
                  </button>
                </div>

                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by name, ID, unit, or creator..."
                    className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-red-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>

              {/* Members List Table / Cards */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-2xs">
                <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600 font-semibold">
                  <span>
                    Showing {displayedMembers.length} {memberFilter === 'mine' ? 'member(s) registered by you' : 'total church member(s)'}
                  </span>
                  <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-medium border border-emerald-200 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Central Database • Synchronized Across All Admins
                  </span>
                </div>

                {displayedMembers.length === 0 ? (
                  <div className="p-12 text-center text-slate-500 space-y-2">
                    <Users className="w-10 h-10 text-slate-300 mx-auto" />
                    <p className="font-bold text-slate-700">No members match your criteria</p>
                    <p className="text-xs text-slate-400">
                      {searchQuery
                        ? 'Try clearing your search query'
                        : 'Any member registered by any administrator will immediately appear here.'}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                    {displayedMembers.slice(0, 100).map((member) => {
                      const isAuthoredByMe = registeredByThisAdmin.some((m) => m.id === member.id);
                      return (
                        <div
                          key={member.id}
                          className="p-3 sm:p-4 hover:bg-slate-50/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3">
                            {member.photoURL ? (
                              <img
                                src={member.photoURL}
                                alt={member.fullName}
                                className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 font-black text-sm flex items-center justify-center shrink-0 border border-slate-200">
                                {member.fullName.charAt(0).toUpperCase()}
                              </div>
                            )}

                            <div>
                              <div className="flex items-center gap-2">
                                <h5 className="font-bold text-slate-900 text-sm">
                                  {member.fullName}
                                </h5>
                                <span className="font-mono text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded font-bold border border-slate-200">
                                  {member.memberId}
                                </span>
                                {isAuthoredByMe && (
                                  <span className="text-[10px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-bold border border-blue-200">
                                    Added by you
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1">
                                {member.department && (
                                  <span className="flex items-center gap-1">
                                    <Building2 className="w-3 h-3 text-slate-400" />
                                    <span>{member.department}</span>
                                  </span>
                                )}
                                {member.unit && (
                                  <span className="flex items-center gap-1">
                                    <Layers className="w-3 h-3 text-slate-400" />
                                    <span>Unit: {member.unit}</span>
                                  </span>
                                )}
                                <span className="text-[11px] text-slate-400">
                                  Registered by:{' '}
                                  <strong className="text-slate-600 font-semibold">
                                    {member.createdBy || 'Administrator'}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenMember(member)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition-all flex items-center gap-1 border border-slate-200"
                            >
                              <span>View Profile</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: ADMINISTRATOR ROSTER & ROLE CONFIGURATION */}
          {activeTab === 'admins' && (
            <div className="space-y-4 animate-fade-in">
              <AdministratorAccessSection
                currentMemberEmail={adminProfile?.email}
                currentMemberName={adminProfile?.displayName}
                highlightAdminUid={adminProfile?.uid}
                isMemberProfileView={false}
              />
            </div>
          )}

          {/* TAB 3: CREDENTIALS & CLEARANCE DETAILS */}
          {activeTab === 'details' && (
            <div className="space-y-4 animate-fade-in max-w-2xl">
              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-red-600" />
                  <span>Administrative Security Identity</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-slate-400 font-semibold block uppercase text-[10px]">
                      Display Name
                    </span>
                    <span className="font-bold text-slate-900 text-sm mt-0.5 block">
                      {adminProfile?.displayName || 'Administrator'}
                    </span>
                  </div>

                  <div>
                    <span className="text-slate-400 font-semibold block uppercase text-[10px]">
                      Email Address
                    </span>
                    <span className="font-mono text-slate-800 text-xs mt-0.5 block">
                      {adminProfile?.email || user?.email}
                    </span>
                  </div>

                  <div>
                    <span className="text-slate-400 font-semibold block uppercase text-[10px]">
                      Assigned Role
                    </span>
                    <span className="font-bold mt-0.5 flex items-center gap-1.5 text-xs text-slate-900">
                      {isSuperAdmin ? (
                        <>
                          <Crown className="w-3.5 h-3.5 text-amber-600" />
                          <span>Super Administrator</span>
                        </>
                      ) : (
                        <>
                          <Shield className="w-3.5 h-3.5 text-blue-600" />
                          <span>Standard Administrator</span>
                        </>
                      )}
                    </span>
                  </div>

                  <div>
                    <span className="text-slate-400 font-semibold block uppercase text-[10px]">
                      Account Status
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-bold mt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Active & Authorized</span>
                    </span>
                  </div>

                  <div className="sm:col-span-2">
                    <span className="text-slate-400 font-semibold block uppercase text-[10px]">
                      Security UID (Firebase Auth)
                    </span>
                    <span className="font-mono text-slate-700 text-[11px] bg-white p-2 rounded-lg border border-slate-200 block mt-1 break-all">
                      {adminProfile?.uid || user?.uid || 'super_admin'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-200 p-4 rounded-2xl text-blue-900 text-xs space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>Real-Time Broadcast & Cloud Firestore Protocol</span>
                </p>
                <p className="text-blue-800 leading-relaxed text-[11px]">
                  All congregation member additions, photo updates, department assignments, and contact records made by any administrator are instantly synchronized across all Administrator Profiles using Cloud Firestore real-time snapshot listeners and client broadcast pipelines.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>
              All member registrations automatically propagate to all Administrator Profiles in real-time.
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onNavigateToConsole && isSuperAdmin && (
              <button
                type="button"
                onClick={onNavigateToConsole}
                className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl font-bold transition-all text-xs"
              >
                Go to Administrator Console
              </button>
            )}
            <button
              id="admin-profile-done-btn"
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold transition-all text-xs"
            >
              Close Profile
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
