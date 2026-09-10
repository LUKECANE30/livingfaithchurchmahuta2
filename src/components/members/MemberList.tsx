import React, { useState } from 'react';
import { useChurch } from '../../context/ChurchContext';
import { useAuth } from '../../context/AuthContext';
import { Member, MemberFilters } from '../../types';
import { getInitialsAvatar } from '../../lib/imageUtils';
import { exportMembersToCSV } from '../../lib/pdfExport';
import { ConfirmModal } from '../common/ConfirmModal';
import { CSVImportModal } from '../common/CSVImportModal';
import {
  Search,
  Filter,
  SlidersHorizontal,
  UserPlus,
  Eye,
  Edit2,
  Trash2,
  Download,
  RotateCcw,
  LayoutGrid,
  Table as TableIcon,
  Phone,
  Calendar,
  Building,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Printer,
  Archive,
  RefreshCw,
  Sparkles,
  Home
} from 'lucide-react';

interface MemberListProps {
  onNavigate: (view: string, memberId?: string) => void;
}

export const MemberList: React.FC<MemberListProps> = ({ onNavigate }) => {
  const {
    filteredMembers,
    deletedMembers,
    filters,
    setFilters,
    resetFilters,
    settings,
    removeMember,
    restoreDeletedMember,
    permanentlyDeleteMember,
    importSpreadsheetData,
    loading,
    members,
    stats,
    allDepartments,
    allUnits,
    checkAndUpdateDatabase,
    runDeduplication,
    lastDatabaseSyncTime,
    isCheckingDatabase
  } = useChurch();

  const { isSuperAdmin } = useAuth();

  const [activeTab, setActiveTab] = useState<'active' | 'archived'>('active');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [showFilterDrawer, setShowFilterDrawer] = useState<boolean>(false);
  const [showCSVModal, setShowCSVModal] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [isDeduplicating, setIsDeduplicating] = useState<boolean>(false);

  // Deletion Modal state
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [deleteType, setDeleteType] = useState<'soft' | 'hard'>('soft');
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const displayList = activeTab === 'active' ? filteredMembers : deletedMembers;

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(displayList.length / pageSize));
  const paginatedMembers = displayList.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const handleExportCSV = () => {
    exportMembersToCSV(displayList, `${settings.memberIdPrefix}_members_${activeTab}.csv`);
  };

  const handleSyncResponses = async () => {
    setIsImporting(true);
    try {
      await importSpreadsheetData();
    } finally {
      setIsImporting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      if (deleteType === 'soft') {
        await removeMember(deleteTarget.memberId);
      } else {
        await permanentlyDeleteMember(deleteTarget.memberId);
      }
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div id="member-list-page" className="space-y-5 animate-fade-in pb-16 lg:pb-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            Church Members Directory
          </h2>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <span className="text-xs sm:text-sm text-slate-500 font-medium">
              Search, filter, manage and export membership records
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Auto-updating list regularly</span>
            </span>
            {lastDatabaseSyncTime && (
              <span className="text-[11px] text-slate-400 font-medium">
                • Last verified: {lastDatabaseSyncTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2.5">
          <button
            id="members-check-database-btn"
            onClick={() => checkAndUpdateDatabase(true)}
            disabled={isCheckingDatabase}
            className="bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 font-bold px-3.5 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-xs transition-colors disabled:opacity-60"
            title="Check the database for all registered members and update the list"
          >
            <RefreshCw className={`w-4 h-4 text-emerald-600 ${isCheckingDatabase ? 'animate-spin' : ''}`} />
            <span>{isCheckingDatabase ? 'Checking Database...' : 'Check Database'}</span>
          </button>

          {isSuperAdmin && (
            <button
              id="members-deduplicate-btn"
              onClick={async () => {
                setIsDeduplicating(true);
                try {
                  await runDeduplication();
                } finally {
                  setIsDeduplicating(false);
                }
              }}
              disabled={isDeduplicating || isCheckingDatabase}
              className="bg-purple-50 border border-purple-200 hover:bg-purple-100 text-purple-800 font-bold px-3.5 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-xs transition-colors disabled:opacity-60"
              title="Audit membership list and remove any duplicated registrations"
            >
              <Sparkles className={`w-4 h-4 text-purple-600 ${isDeduplicating ? 'animate-spin' : ''}`} />
              <span>{isDeduplicating ? 'Deduplicating...' : 'Deduplicate'}</span>
            </button>
          )}

          <button
            id="members-sync-responses-btn"
            onClick={() => setShowCSVModal(true)}
            className="bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 font-bold px-3.5 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-xs transition-colors"
            title="Import/sync all responses from the Google Form spreadsheet CSV"
          >
            <RefreshCw className="w-4 h-4 text-red-600" />
            <span>Sync / Import CSV</span>
          </button>

          <button
            id="members-export-csv-btn"
            onClick={handleExportCSV}
            className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold px-3.5 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-xs transition-colors"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Export CSV</span>
          </button>

          <button
            id="members-add-new-btn"
            onClick={() => onNavigate('add_member')}
            className="bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold px-4 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-md hover:shadow-lg shadow-red-600/25 transition-all active:scale-95 tracking-tight"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Member</span>
          </button>
        </div>
      </div>

      {/* Tabs: Active vs Archived */}
      <div className="flex items-center justify-between border-b border-slate-200 gap-4">
        <div className="flex items-center gap-2">
          <button
            id="members-active-tab-btn"
            onClick={() => {
              setActiveTab('active');
              setCurrentPage(1);
            }}
            className={`pb-3 px-3 text-sm font-extrabold border-b-2 flex items-center gap-2 transition-all tracking-tight ${
              activeTab === 'active'
                ? 'border-red-600 text-red-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <span>Active Congregation</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 font-black">
              {filteredMembers.length}
            </span>
          </button>

          <button
            id="members-archived-tab-btn"
            onClick={() => {
              setActiveTab('archived');
              setCurrentPage(1);
            }}
            className={`pb-3 px-3 text-sm font-extrabold border-b-2 flex items-center gap-2 transition-all tracking-tight ${
              activeTab === 'archived'
                ? 'border-red-600 text-red-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Archive className="w-4 h-4" />
            <span>Archived Records</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 font-black">
              {deletedMembers.length}
            </span>
          </button>
        </div>

        {/* View Mode Toggle */}
        <div className="hidden sm:flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded-lg transition-colors ${
              viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
            }`}
            title="Table View"
          >
            <TableIcon className="w-4 h-4" />
          </button>
          <button
            onClick={() => setViewMode('grid')}
            className={`p-1.5 rounded-lg transition-colors ${
              viewMode === 'grid' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
            }`}
            title="Grid Cards View"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          {/* Search Field */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              id="members-search-input"
              value={filters.searchQuery}
              onChange={(e) => {
                setFilters((prev) => ({ ...prev, searchQuery: e.target.value }));
                setCurrentPage(1);
              }}
              placeholder="Search by Full Name, Member ID (e.g. GGC-000001), Phone number, or Department..."
              className="w-full bg-slate-50 text-sm text-slate-900 placeholder-slate-400 pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all"
            />
          </div>

          {/* Filter Trigger Button */}
          <button
            id="members-filter-drawer-toggle"
            onClick={() => setShowFilterDrawer(!showFilterDrawer)}
            className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
              showFilterDrawer
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Filter className="w-4 h-4 text-slate-500" />
            <span>Filters & Sort</span>
            {(filters.gender !== 'all' ||
              filters.department !== 'all' ||
              filters.unit !== 'all' ||
              filters.membershipStatus !== 'all' ||
              filters.baptismStatus !== 'all' ||
              filters.ageRange !== 'all') && (
              <span className="w-2 h-2 rounded-full bg-amber-500" />
            )}
          </button>

          {/* Reset Filters */}
          <button
            onClick={() => {
              resetFilters();
              setCurrentPage(1);
            }}
            className="px-3 py-2.5 text-xs text-slate-500 hover:text-slate-800 font-medium flex items-center justify-center gap-1.5"
            title="Reset Filters"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>

        {/* Collapsible Filter & Sorting Controls */}
        {showFilterDrawer && (
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 animate-fade-in text-xs">
            {/* WSF Cell Fellowship Filter */}
            <div>
              <label className="block font-bold text-slate-600 mb-1">WSF Cell Fellowship</label>
              <select
                value={filters.unit}
                onChange={(e) => {
                  setFilters((prev) => ({ ...prev, unit: e.target.value }));
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium text-slate-800 focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">All WSF Centers ({members.length})</option>
                <option value="unassigned">⚠️ Unassigned ({stats.unassignedWsf})</option>
                <option value="assigned">✅ Assigned Centers ({stats.assignedWsf})</option>
                {allUnits.map((u) => {
                  const count = members.filter(
                    (m) => (m.unit || '').toLowerCase().trim() === u.toLowerCase().trim()
                  ).length;
                  return (
                    <option key={u} value={u}>
                      {u} Center ({count})
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Gender Filter */}
            <div>
              <label className="block font-bold text-slate-600 mb-1">Gender</label>
              <select
                value={filters.gender}
                onChange={(e) => {
                  setFilters((prev) => ({ ...prev, gender: e.target.value }));
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium text-slate-800 focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">All Genders</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>

            {/* Department Filter */}
            <div>
              <label className="block font-bold text-slate-600 mb-1">Department / Ministry</label>
              <select
                value={filters.department}
                onChange={(e) => {
                  setFilters((prev) => ({ ...prev, department: e.target.value }));
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium text-slate-800 focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">All Departments ({members.length})</option>
                <option value="assigned">Assigned to Ministry ({stats.assignedDepartment})</option>
                <option value="unassigned">General Assembly / Unassigned ({stats.unassignedDepartment})</option>
                {allDepartments.map((dept) => {
                  const count = members.filter(
                    (m) => (m.department || '').toLowerCase().trim() === dept.toLowerCase().trim()
                  ).length;
                  return (
                    <option key={dept} value={dept}>
                      {dept} ({count})
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Membership Status */}
            <div>
              <label className="block font-bold text-slate-600 mb-1">Membership Status</label>
              <select
                value={filters.membershipStatus}
                onChange={(e) => {
                  setFilters((prev) => ({ ...prev, membershipStatus: e.target.value }));
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium text-slate-800 focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Probation">Probation</option>
                <option value="Transferred">Transferred</option>
              </select>
            </div>

            {/* Baptism Status */}
            <div>
              <label className="block font-bold text-slate-600 mb-1">Baptism Status</label>
              <select
                value={filters.baptismStatus}
                onChange={(e) => {
                  setFilters((prev) => ({ ...prev, baptismStatus: e.target.value }));
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium text-slate-800 focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">All</option>
                <option value="Baptized">Baptized</option>
                <option value="Not Baptized">Not Baptized</option>
                <option value="In Progress">In Progress</option>
              </select>
            </div>

            {/* Age Range */}
            <div>
              <label className="block font-bold text-slate-600 mb-1">Age Bracket</label>
              <select
                value={filters.ageRange}
                onChange={(e) => {
                  setFilters((prev) => ({ ...prev, ageRange: e.target.value }));
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium text-slate-800 focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">All Ages</option>
                <option value="0-17">Children / Teens (0-17)</option>
                <option value="18-35">Youth / Young Adults (18-35)</option>
                <option value="36-50">Adults (36-50)</option>
                <option value="51-65">Senior Adults (51-65)</option>
                <option value="66+">Elders (66+)</option>
              </select>
            </div>

            {/* Sort Field & Direction */}
            <div className="sm:col-span-2 lg:col-span-2 flex gap-2">
              <div className="flex-1">
                <label className="block font-bold text-slate-600 mb-1">Sort By</label>
                <select
                  value={filters.sortBy}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      sortBy: e.target.value as MemberFilters['sortBy']
                    }))
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium text-slate-800 focus:ring-2 focus:ring-amber-500"
                >
                  <option value="fullName">Full Name</option>
                  <option value="memberId">Member ID</option>
                  <option value="dateJoined">Date Joined</option>
                  <option value="dateOfBirth">Date of Birth</option>
                  <option value="createdAt">Date Created</option>
                </select>
              </div>

              <div className="w-32">
                <label className="block font-bold text-slate-600 mb-1">Direction</label>
                <select
                  value={filters.sortDirection}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      sortDirection: e.target.value as 'asc' | 'desc'
                    }))
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-medium text-slate-800 focus:ring-2 focus:ring-amber-500"
                >
                  <option value="asc">Ascending</option>
                  <option value="desc">Descending</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Manual WSF Assignment Notice Banner */}
      {stats.unassignedWsf > 0 && activeTab === 'active' && filters.unit !== 'unassigned' && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-xs animate-fade-in">
          <div className="flex items-center gap-2.5 text-amber-900">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0 animate-pulse" />
            <span className="leading-relaxed">
              <strong>{stats.unassignedWsf} members</strong> currently have no WSF Cell Fellowship assigned. Automatic assignments were reset so each member can be manually assigned by members and Super Admin.
            </span>
          </div>
          <button
            onClick={() => {
              setFilters((prev) => ({ ...prev, unit: 'unassigned' }));
              setCurrentPage(1);
            }}
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 shadow-xs transition-colors"
          >
            Filter Unassigned Members
          </button>
        </div>
      )}

      {/* Members Content: Table vs Grid Cards */}
      {paginatedMembers.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 shadow-sm space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 mx-auto flex items-center justify-center">
            <Search className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">No Member Records Found</h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto mt-1">
              No matching records found with the applied filters or search criteria.
            </p>
          </div>
          <button
            onClick={() => resetFilters()}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition-colors"
          >
            Clear Search & Filters
          </button>
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table id="members-directory-table" className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Member Name</th>
                  <th className="py-3.5 px-4">Member ID</th>
                  <th className="py-3.5 px-4">Phone Number</th>
                  <th className="py-3.5 px-4">Department / Unit</th>
                  <th className="py-3.5 px-4">Gender & DOB</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm text-slate-700 font-medium">
                {paginatedMembers.map((member) => {
                  return (
                    <tr
                      key={member.id}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                      onClick={() => onNavigate('profile', member.memberId)}
                    >
                      {/* Photo & Name */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {member.photoURL ? (
                            <img
                              src={member.photoURL}
                              alt={member.fullName}
                              className="w-10 h-10 rounded-xl object-cover border border-slate-200 shadow-xs shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-900 font-extrabold text-xs flex items-center justify-center shrink-0 border border-slate-200">
                              {getInitialsAvatar(member.fullName)}
                            </div>
                          )}
                          <div>
                            <p className="font-extrabold text-slate-900 group-hover:text-amber-600 transition-colors line-clamp-1 tracking-tight">
                              {member.fullName}
                            </p>
                            <p className="text-[11px] font-medium text-slate-500 line-clamp-1">{member.email || 'No email registered'}</p>
                          </div>
                        </div>
                      </td>

                      {/* Member ID */}
                      <td className="py-3 px-4 font-mono font-extrabold text-xs text-amber-700">
                        {member.memberId}
                      </td>

                      {/* Phone */}
                      <td className="py-3 px-4 font-bold text-slate-800">
                        {member.phoneNumber}
                      </td>

                      {/* Department / Unit */}
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-800 line-clamp-1">
                          {member.department || 'General Assembly'}
                        </p>
                        {member.unit ? (
                          <p className="text-[11px] text-slate-600 font-medium flex items-center gap-1 line-clamp-1 mt-0.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                            <span>WSF: {member.unit}</span>
                          </p>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 mt-0.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                            WSF: Unassigned
                          </span>
                        )}
                      </td>

                      {/* Gender & DOB */}
                      <td className="py-3 px-4 text-xs">
                        <span className="font-bold text-slate-800">{member.gender}</span>
                        {member.dateOfBirth && (
                          <p className="text-[11px] text-slate-500 font-medium">DOB: {member.dateOfBirth}</p>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wider ${
                            member.membershipStatus === 'Active'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {member.membershipStatus}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          {activeTab === 'active' ? (
                            <>
                              <button
                                onClick={() => onNavigate('profile', member.memberId)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-slate-100 transition-colors"
                                title="View Member Profile"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              <button
                                onClick={() => onNavigate('edit_member', member.memberId)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 transition-colors"
                                title="Edit Member Record"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>

                              <button
                                onClick={() => {
                                  setDeleteTarget(member);
                                  setDeleteType('soft');
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                title="Archive / Delete Member"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => restoreDeletedMember(member.memberId)}
                                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors flex items-center gap-1 text-xs font-bold"
                                title="Restore Member Record"
                              >
                                <RotateCcw className="w-4 h-4" />
                                <span>Restore</span>
                              </button>

                              {isSuperAdmin && (
                                <button
                                  onClick={() => {
                                    setDeleteTarget(member);
                                    setDeleteType('hard');
                                  }}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors text-xs font-bold"
                                  title="Permanently Purge Record"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* GRID CARDS VIEW (Responsive mobile & tablet) */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {paginatedMembers.map((member) => (
            <div
              key={member.id}
              onClick={() => onNavigate('profile', member.memberId)}
              className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md hover:border-amber-300 transition-all cursor-pointer space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  {member.photoURL ? (
                    <img
                      src={member.photoURL}
                      alt={member.fullName}
                      className="w-12 h-12 rounded-2xl object-cover border border-slate-200 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-900 font-bold text-sm flex items-center justify-center shrink-0">
                      {getInitialsAvatar(member.fullName)}
                    </div>
                  )}
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm line-clamp-1">
                      {member.fullName}
                    </h4>
                    <span className="font-mono text-xs text-amber-600 font-semibold">
                      {member.memberId}
                    </span>
                  </div>
                </div>

                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                    member.membershipStatus === 'Active'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {member.membershipStatus}
                </span>
              </div>

              <div className="text-xs text-slate-600 space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{member.phoneNumber}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Building className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="line-clamp-1">{member.department || 'General Assembly'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Home className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  {member.unit ? (
                    <span className="line-clamp-1 font-semibold text-slate-800">WSF: {member.unit}</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                      WSF: Unassigned
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>DOB: {member.dateOfBirth} ({member.gender})</span>
                </div>
              </div>

              <div
                className="flex items-center justify-between pt-3 border-t border-slate-100"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={() => onNavigate('profile', member.memberId)}
                  className="text-xs font-bold text-amber-600 hover:text-amber-700 flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" /> View Profile
                </button>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => onNavigate('edit_member', member.memberId)}
                    className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-slate-100 transition-colors"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      setDeleteTarget(member);
                      setDeleteType('soft');
                    }}
                    className="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination Controls */}
      {displayList.length > pageSize && (
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="text-slate-600 font-medium">
            Showing {(currentPage - 1) * pageSize + 1} to{' '}
            {Math.min(currentPage * pageSize, displayList.length)} of {displayList.length} members
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <span className="font-bold text-slate-800 px-3 py-1 bg-slate-100 rounded-xl">
              Page {currentPage} of {totalPages}
            </span>

            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Deletion / Archive Confirmation Modal */}
      <ConfirmModal
        isOpen={!!deleteTarget}
        title={deleteType === 'soft' ? 'Archive Church Member Record' : 'Permanently Delete Record'}
        message={
          deleteType === 'soft'
            ? `Are you sure you want to archive/soft-delete ${deleteTarget?.fullName} (${deleteTarget?.memberId})? This record will be moved to the archive and can be restored at any time by an authorized administrator.`
            : `Are you sure you want to permanently destroy the record and photo for ${deleteTarget?.fullName} (${deleteTarget?.memberId}) from Firebase? This action CANNOT be undone.`
        }
        confirmText={deleteType === 'soft' ? 'Archive Member' : 'Permanently Delete'}
        isDestructive={true}
        loading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* CSV Import / Sync Modal */}
      <CSVImportModal
        isOpen={showCSVModal}
        onClose={() => setShowCSVModal(false)}
      />
    </div>
  );
};
