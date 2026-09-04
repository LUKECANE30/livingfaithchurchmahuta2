import React, { useState, useMemo } from 'react';
import { useChurch } from '../../context/ChurchContext';
import { useAuth } from '../../context/AuthContext';
import { ConfirmModal } from '../common/ConfirmModal';
import { getInitialsAvatar } from '../../lib/imageUtils';
import {
  Building2,
  Users,
  Plus,
  ArrowRight,
  Shield,
  Layers,
  Sparkles,
  Search,
  CheckCircle2,
  Home,
  MapPin,
  RotateCcw,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  User,
  Phone,
  ArrowUpDown,
  Filter,
  Eye
} from 'lucide-react';

interface DepartmentsViewProps {
  onNavigate: (view: string, memberId?: string) => void;
}

export const DepartmentsView: React.FC<DepartmentsViewProps> = ({ onNavigate }) => {
  const {
    settings,
    stats,
    members,
    allDepartments,
    allUnits,
    setFilters,
    saveChurchSettings,
    showToast,
    resetAllWSFAssignments
  } = useChurch();
  const { isSuperAdmin } = useAuth();

  const [newDepartment, setNewDepartment] = useState<string>('');
  const [newUnit, setNewUnit] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'departments' | 'units'>('departments');
  const [showResetWSFModal, setShowResetWSFModal] = useState<boolean>(false);
  const [isResettingWSF, setIsResettingWSF] = useState<boolean>(false);

  // Search, filter, and roster states
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterWithMembersOnly, setFilterWithMembersOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'count-desc' | 'count-asc' | 'name-asc'>('count-desc');
  const [expandedRosterKey, setExpandedRosterKey] = useState<string | null>(null);

  const toggleRoster = (key: string) => {
    setExpandedRosterKey((prev) => (prev === key ? null : key));
  };

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newDepartment.trim();
    if (!trimmed) return;
    if (settings.departments.map((d) => d.toLowerCase()).includes(trimmed.toLowerCase())) {
      showToast('error', 'Department already exists.');
      return;
    }

    const updated = [...settings.departments, trimmed];
    await saveChurchSettings({ departments: updated });
    setNewDepartment('');
    showToast('success', `Added "${trimmed}" to Church Departments.`);
  };

  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newUnit.trim();
    if (!trimmed) return;
    if (settings.units.map((u) => u.toLowerCase()).includes(trimmed.toLowerCase())) {
      showToast('error', 'WSF Cell Fellowship already exists.');
      return;
    }

    const updated = [...settings.units, trimmed];
    await saveChurchSettings({ units: updated });
    setNewUnit('');
    showToast('success', `Added "${trimmed}" to Winners Satellite Fellowship (WSF).`);
  };

  const handleDepartmentClick = (deptName: string) => {
    setFilters((prev) => ({
      ...prev,
      department: deptName,
      searchQuery: '',
    }));
    onNavigate('members');
  };

  const handleUnitClick = (unitName: string) => {
    setFilters((prev) => ({
      ...prev,
      unit: unitName,
      searchQuery: '',
    }));
    onNavigate('members');
  };

  const handleUnassignedWsfClick = () => {
    setFilters((prev) => ({
      ...prev,
      unit: 'unassigned',
      searchQuery: '',
    }));
    onNavigate('members');
  };

  const handleUnassignedDeptClick = () => {
    setFilters((prev) => ({
      ...prev,
      department: 'unassigned',
      searchQuery: '',
    }));
    onNavigate('members');
  };

  const handleConfirmResetWSF = async () => {
    setIsResettingWSF(true);
    try {
      await resetAllWSFAssignments();
      setShowResetWSFModal(false);
    } finally {
      setIsResettingWSF(false);
    }
  };

  // Group and compute exact statistics for each Department from member profiles
  const departmentItems = useMemo(() => {
    return allDepartments.map((dept) => {
      const deptMembers = members.filter(
        (m) => (m.department || '').toLowerCase().trim() === dept.toLowerCase().trim()
      );
      const maleCount = deptMembers.filter((m) => m.gender === 'Male').length;
      const femaleCount = deptMembers.filter((m) => m.gender === 'Female').length;
      const baptizedCount = deptMembers.filter((m) => m.baptismStatus === 'Baptized').length;
      const activeCount = deptMembers.filter((m) => m.membershipStatus === 'Active').length;
      const percent = Math.round((deptMembers.length / (members.length || 1)) * 100);

      return {
        name: dept,
        members: deptMembers,
        count: deptMembers.length,
        maleCount,
        femaleCount,
        baptizedCount,
        activeCount,
        percent,
      };
    });
  }, [allDepartments, members]);

  // General Assembly / Unassigned Department members
  const unassignedDeptMembers = useMemo(() => {
    return members.filter((m) => {
      const d = (m.department || '').toLowerCase().trim();
      return !d || d === 'unassigned' || d === 'general assembly';
    });
  }, [members]);

  // Filter and sort Departments
  const filteredDepartments = useMemo(() => {
    let list = departmentItems.filter((item) => {
      if (filterWithMembersOnly && item.count === 0) return false;
      if (searchQuery.trim()) {
        return item.name.toLowerCase().includes(searchQuery.toLowerCase().trim());
      }
      return true;
    });

    if (sortBy === 'count-desc') {
      list = [...list].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    } else if (sortBy === 'count-asc') {
      list = [...list].sort((a, b) => a.count - b.count || a.name.localeCompare(b.name));
    } else if (sortBy === 'name-asc') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [departmentItems, filterWithMembersOnly, searchQuery, sortBy]);

  // Group and compute exact statistics for each WSF Unit from member profiles
  const unitItems = useMemo(() => {
    return allUnits.map((unit) => {
      const unitMembers = members.filter(
        (m) => (m.unit || '').toLowerCase().trim() === unit.toLowerCase().trim()
      );
      const maleCount = unitMembers.filter((m) => m.gender === 'Male').length;
      const femaleCount = unitMembers.filter((m) => m.gender === 'Female').length;
      const baptizedCount = unitMembers.filter((m) => m.baptismStatus === 'Baptized').length;
      const activeCount = unitMembers.filter((m) => m.membershipStatus === 'Active').length;
      const percent = Math.round((unitMembers.length / (members.length || 1)) * 100);

      return {
        name: unit,
        members: unitMembers,
        count: unitMembers.length,
        maleCount,
        femaleCount,
        baptizedCount,
        activeCount,
        percent,
      };
    });
  }, [allUnits, members]);

  // Unassigned WSF members
  const unassignedWsfMembers = useMemo(() => {
    return members.filter((m) => {
      const u = (m.unit || '').toLowerCase().trim();
      return !u || u === 'unassigned';
    });
  }, [members]);

  // Filter and sort WSF Units
  const filteredUnits = useMemo(() => {
    let list = unitItems.filter((item) => {
      if (filterWithMembersOnly && item.count === 0) return false;
      if (searchQuery.trim()) {
        return item.name.toLowerCase().includes(searchQuery.toLowerCase().trim());
      }
      return true;
    });

    if (sortBy === 'count-desc') {
      list = [...list].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    } else if (sortBy === 'count-asc') {
      list = [...list].sort((a, b) => a.count - b.count || a.name.localeCompare(b.name));
    } else if (sortBy === 'name-asc') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [unitItems, filterWithMembersOnly, searchQuery, sortBy]);

  // Member avatar preview component
  const MemberAvatarStack = ({ memberList }: { memberList: typeof members }) => {
    const previewList = memberList.slice(0, 5);
    const remainder = memberList.length - previewList.length;

    if (previewList.length === 0) {
      return (
        <span className="text-[11px] text-slate-400 font-medium italic">
          No members assigned yet
        </span>
      );
    }

    return (
      <div className="flex items-center gap-1.5 flex-wrap">
        <div className="flex -space-x-2 overflow-hidden py-1">
          {previewList.map((m) => (
            <div
              key={m.id}
              title={`${m.fullName} (${m.memberId})`}
              className="inline-block h-7 w-7 rounded-full ring-2 ring-white overflow-hidden bg-slate-200 shrink-0 shadow-xs"
            >
              {m.photoURL ? (
                <img
                  src={m.photoURL}
                  alt={m.fullName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center text-[10px] font-bold text-slate-700 bg-red-100 text-red-800">
                  {getInitialsAvatar(m.fullName)}
                </div>
              )}
            </div>
          ))}
        </div>
        {remainder > 0 && (
          <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
            +{remainder} more
          </span>
        )}
      </div>
    );
  };

  return (
    <div id="departments-view-page" className="space-y-6 animate-fade-in pb-16 lg:pb-8">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 text-slate-900 shadow-sm border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 text-red-700 text-xs font-extrabold uppercase tracking-wider mb-2 border border-red-200">
            <Building2 className="w-3.5 h-3.5 text-red-600" />
            <span>Ministry & WSF Cell Administration</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight">
            Departments & Winners Satellite Fellowship
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl font-medium mt-1">
            Real-time membership distribution across Church Ministries, Service Wings, and Winners Satellite Fellowship (WSF) Cell Centers based on each member's verified profile.
          </p>
        </div>

        {/* Global Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-center min-w-[100px]">
            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Total Members</p>
            <p className="text-2xl font-black text-slate-950">{members.length}</p>
          </div>
          <div className="bg-red-50 p-3.5 rounded-2xl border border-red-200 text-center min-w-[100px]">
            <p className="text-[10px] text-red-700 font-bold uppercase tracking-wider">In Workforce</p>
            <p className="text-2xl font-black text-red-600">{stats.assignedDepartment}</p>
          </div>
          <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-200 text-center min-w-[100px]">
            <p className="text-[10px] text-emerald-700 font-bold uppercase tracking-wider">WSF Assigned</p>
            <p className="text-2xl font-black text-emerald-700">{stats.assignedWsf}</p>
          </div>
          <div className="bg-amber-50 p-3.5 rounded-2xl border border-amber-200 text-center min-w-[100px]">
            <p className="text-[10px] text-amber-700 font-bold uppercase tracking-wider">WSF Unassigned</p>
            <p className="text-2xl font-black text-amber-700">{stats.unassignedWsf}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto">
        <button
          onClick={() => {
            setActiveTab('departments');
            setExpandedRosterKey(null);
          }}
          className={`pb-3 px-4 text-sm font-bold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${
            activeTab === 'departments'
              ? 'border-red-600 text-red-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 className="w-4 h-4 text-red-600" />
          <span>Church Departments ({departmentItems.length})</span>
          <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-bold">
            {stats.assignedDepartment} members
          </span>
        </button>

        <button
          onClick={() => {
            setActiveTab('units');
            setExpandedRosterKey(null);
          }}
          className={`pb-3 px-4 text-sm font-bold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${
            activeTab === 'units'
              ? 'border-red-600 text-red-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Home className="w-4 h-4 text-red-600" />
          <span>Winners Satellite Fellowship ({unitItems.length})</span>
          <span className="text-xs bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold">
            {stats.assignedWsf} assigned
          </span>
        </button>
      </div>

      {/* Search and Sorting Toolbar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeTab === 'departments'
                ? 'Search department or service wing by name...'
                : 'Search WSF Cell Center by name...'
            }
            className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Filter With Members Toggle */}
          <button
            type="button"
            onClick={() => setFilterWithMembersOnly(!filterWithMembersOnly)}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border ${
              filterWithMembersOnly
                ? 'bg-red-50 text-red-700 border-red-200'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Only with Members (&gt;0)</span>
          </button>

          {/* Sort Selector */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-transparent border-none text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="count-desc">Most Members</option>
              <option value="count-asc">Fewest Members</option>
              <option value="name-asc">Name (A-Z)</option>
            </select>
          </div>
        </div>
      </div>

      {/* DEPARTMENTS TAB */}
      {activeTab === 'departments' && (
        <div className="space-y-6">
          {/* Add Department for Super Admin */}
          {isSuperAdmin && (
            <form
              onSubmit={handleAddDepartment}
              className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center gap-3"
            >
              <input
                type="text"
                value={newDepartment}
                onChange={(e) => setNewDepartment(e.target.value)}
                placeholder="Enter new ministry department name (e.g. Media & Broadcast, Evangelism...)"
                className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
              />
              <button
                type="submit"
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shrink-0 transition-colors shadow-xs"
              >
                <Plus className="w-4 h-4 text-red-500" />
                <span>Add Department</span>
              </button>
            </form>
          )}

          {/* Department Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* General Assembly / Unassigned Department Card */}
            <div
              className={`bg-white rounded-2xl border-2 transition-all p-5 space-y-4 shadow-xs ${
                unassignedDeptMembers.length > 0
                  ? 'border-amber-300 bg-gradient-to-br from-amber-50/30 to-white'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-black">
                  <Users className="w-5 h-5 text-amber-700" />
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-black bg-amber-100 text-amber-900 border border-amber-300">
                    {unassignedDeptMembers.length} Member{unassignedDeptMembers.length !== 1 ? 's' : ''}
                  </span>
                  <p className="text-[11px] text-amber-700 font-bold mt-1">
                    {Math.round((unassignedDeptMembers.length / (members.length || 1)) * 100)}% of congregation
                  </p>
                </div>
              </div>

              <div>
                <h4 className="font-black text-slate-950 text-base">General Assembly / Congregation</h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Members not yet assigned to a functional ministry or service workforce wing.
                </p>
              </div>

              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="bg-amber-500 h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.max(
                      Math.round((unassignedDeptMembers.length / (members.length || 1)) * 100),
                      unassignedDeptMembers.length > 0 ? 4 : 0
                    )}%`
                  }}
                />
              </div>

              {/* Members Avatar Preview */}
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  Member Profiles Preview
                </p>
                <MemberAvatarStack memberList={unassignedDeptMembers} />
              </div>

              {/* Actions & Roster Toggle */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => toggleRoster('dept_general_assembly')}
                  className="text-xs font-bold text-slate-700 hover:text-slate-900 flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition-colors"
                >
                  {expandedRosterKey === 'dept_general_assembly' ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Hide Roster</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>View Roster ({unassignedDeptMembers.length})</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleUnassignedDeptClick}
                  className="text-xs font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1 underline underline-offset-2"
                >
                  <span>Directory</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Expanded In-Card Roster */}
              {expandedRosterKey === 'dept_general_assembly' && (
                <div className="pt-3 border-t border-slate-200 space-y-2 max-h-60 overflow-y-auto pr-1">
                  {unassignedDeptMembers.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => onNavigate('profile', m.id)}
                      className="p-2 rounded-xl bg-white border border-slate-200 hover:border-amber-400 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <div className="w-7 h-7 rounded-full bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center text-[10px] font-bold text-slate-700">
                          {m.photoURL ? (
                            <img src={m.photoURL} alt={m.fullName} className="w-full h-full object-cover" />
                          ) : (
                            getInitialsAvatar(m.fullName)
                          )}
                        </div>
                        <div className="truncate">
                          <p className="text-xs font-bold text-slate-900 truncate">{m.fullName}</p>
                          <p className="text-[10px] text-slate-500 font-mono">{m.memberId}</p>
                        </div>
                      </div>
                      <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Configured Departments Cards */}
            {filteredDepartments.map((dept) => {
              const rosterKey = `dept_${dept.name}`;
              const isExpanded = expandedRosterKey === rosterKey;

              return (
                <div
                  key={dept.name}
                  className="bg-white rounded-2xl border border-slate-200 hover:border-red-300 transition-all p-5 space-y-4 shadow-xs group"
                >
                  {/* Card Header: Icon & Exact Count Badge */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center font-black group-hover:bg-red-600 group-hover:text-white transition-colors">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div className="text-right">
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-black bg-red-50 text-red-700 border border-red-200">
                        {dept.count} Member{dept.count !== 1 ? 's' : ''}
                      </span>
                      <p className="text-[11px] text-slate-500 font-bold mt-1">
                        {dept.percent}% of congregation
                      </p>
                    </div>
                  </div>

                  {/* Department Title */}
                  <div>
                    <h4 className="font-black text-slate-950 text-base group-hover:text-red-600 transition-colors">
                      {dept.name}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5 font-medium">
                      Living Faith Church Ministry Wing
                    </p>
                  </div>

                  {/* Congregation Percentage Progress Bar */}
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="bg-red-600 h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(dept.percent, dept.count > 0 ? 4 : 0)}%`
                      }}
                    />
                  </div>

                  {/* Demographics Pill Chips */}
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Male</p>
                      <p className="text-xs font-black text-slate-900">{dept.maleCount}</p>
                    </div>
                    <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Female</p>
                      <p className="text-xs font-black text-slate-900">{dept.femaleCount}</p>
                    </div>
                    <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Baptized</p>
                      <p className="text-xs font-black text-slate-900">{dept.baptizedCount}</p>
                    </div>
                  </div>

                  {/* Member Profiles Avatars Stack */}
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                      Assigned Members
                    </p>
                    <MemberAvatarStack memberList={dept.members} />
                  </div>

                  {/* Actions & Roster Toggle */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleRoster(rosterKey)}
                      className="text-xs font-bold text-slate-700 hover:text-slate-900 flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition-colors"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>Hide Roster</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>View Roster ({dept.count})</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDepartmentClick(dept.name)}
                      className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1 underline underline-offset-2"
                    >
                      <span>Directory</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Expanded In-Card Roster */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-slate-200 space-y-2 max-h-60 overflow-y-auto pr-1">
                      {dept.members.length === 0 ? (
                        <p className="text-xs text-slate-400 italic py-2 text-center">
                          No members currently assigned to this department.
                        </p>
                      ) : (
                        dept.members.map((m) => (
                          <div
                            key={m.id}
                            onClick={() => onNavigate('profile', m.id)}
                            className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2 truncate">
                              <div className="w-7 h-7 rounded-full bg-slate-200 overflow-hidden shrink-0 flex items-center justify-center text-[10px] font-bold text-slate-700">
                                {m.photoURL ? (
                                  <img src={m.photoURL} alt={m.fullName} className="w-full h-full object-cover" />
                                ) : (
                                  getInitialsAvatar(m.fullName)
                                )}
                              </div>
                              <div className="truncate">
                                <p className="text-xs font-bold text-slate-900 truncate">{m.fullName}</p>
                                <p className="text-[10px] text-slate-500 font-mono">
                                  {m.memberId} • {m.gender}
                                </p>
                              </div>
                            </div>
                            <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* UNITS TAB (WINNERS SATELLITE FELLOWSHIP) */}
      {activeTab === 'units' && (
        <div className="space-y-6">
          {/* Manual WSF Assignment Policy Card */}
          <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                <h3 className="text-sm font-bold text-amber-950">
                  Manual WSF Cell Fellowship Assignment Active
                </h3>
              </div>
              <p className="text-xs text-amber-800 max-w-2xl leading-relaxed">
                Automatic WSF assignments have been removed. Every congregation member must be manually assigned to their residential Winners Satellite Fellowship center by the member or Super Admin.
              </p>
            </div>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setShowResetWSFModal(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs shrink-0 transition-colors shadow-xs"
              >
                <RotateCcw className="w-4 h-4 text-amber-600" />
                <span>Reset All WSF Assignments</span>
              </button>
            )}
          </div>

          {/* Add WSF Unit Form for Super Admin */}
          {isSuperAdmin && (
            <form
              onSubmit={handleAddUnit}
              className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center gap-3"
            >
              <input
                type="text"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="Enter new WSF Cell Fellowship center name (e.g. Goshen, Jeremiah, Victory...)"
                className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
              />
              <button
                type="submit"
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shrink-0 transition-colors shadow-xs"
              >
                <Plus className="w-4 h-4 text-red-500" />
                <span>Add WSF Center</span>
              </button>
            </form>
          )}

          {/* WSF Units Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* Unassigned WSF Members Card */}
            <div
              className={`bg-white rounded-2xl border-2 transition-all p-5 space-y-4 shadow-xs ${
                unassignedWsfMembers.length > 0
                  ? 'border-amber-300 bg-gradient-to-br from-amber-50/40 to-white'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-black">
                  <AlertTriangle className="w-5 h-5 text-amber-700" />
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-black bg-amber-100 text-amber-900 border border-amber-300">
                    {unassignedWsfMembers.length} Unassigned
                  </span>
                  <p className="text-[11px] text-amber-700 font-bold mt-1">
                    {Math.round((unassignedWsfMembers.length / (members.length || 1)) * 100)}% of congregation
                  </p>
                </div>
              </div>

              <div>
                <h4 className="font-black text-slate-950 text-base">Unassigned WSF Members</h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Congregation members awaiting manual assignment to a local Winners Satellite Fellowship center.
                </p>
              </div>

              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="bg-amber-500 h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.max(
                      Math.round((unassignedWsfMembers.length / (members.length || 1)) * 100),
                      unassignedWsfMembers.length > 0 ? 4 : 0
                    )}%`
                  }}
                />
              </div>

              {/* Members Avatar Preview */}
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  Members Needing Assignment
                </p>
                <MemberAvatarStack memberList={unassignedWsfMembers} />
              </div>

              {/* Actions & Roster Toggle */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => toggleRoster('wsf_unassigned')}
                  className="text-xs font-bold text-slate-700 hover:text-slate-900 flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition-colors"
                >
                  {expandedRosterKey === 'wsf_unassigned' ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Hide Roster</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>View Roster ({unassignedWsfMembers.length})</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleUnassignedWsfClick}
                  className="text-xs font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1 underline underline-offset-2"
                >
                  <span>Assign in Directory</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Expanded In-Card Roster */}
              {expandedRosterKey === 'wsf_unassigned' && (
                <div className="pt-3 border-t border-slate-200 space-y-2 max-h-60 overflow-y-auto pr-1">
                  {unassignedWsfMembers.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => onNavigate('profile', m.id)}
                      className="p-2 rounded-xl bg-white border border-slate-200 hover:border-amber-400 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <div className="w-7 h-7 rounded-full bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center text-[10px] font-bold text-slate-700">
                          {m.photoURL ? (
                            <img src={m.photoURL} alt={m.fullName} className="w-full h-full object-cover" />
                          ) : (
                            getInitialsAvatar(m.fullName)
                          )}
                        </div>
                        <div className="truncate">
                          <p className="text-xs font-bold text-slate-900 truncate">{m.fullName}</p>
                          <p className="text-[10px] text-slate-500 font-mono">
                            {m.memberId} • {m.phoneNumber || 'No Phone'}
                          </p>
                        </div>
                      </div>
                      <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Configured WSF Center Cards */}
            {filteredUnits.map((unit) => {
              const rosterKey = `wsf_${unit.name}`;
              const isExpanded = expandedRosterKey === rosterKey;

              return (
                <div
                  key={unit.name}
                  className="bg-white rounded-2xl border border-slate-200 hover:border-red-300 transition-all p-5 space-y-4 shadow-xs group"
                >
                  {/* Card Header: Icon & Exact Count Badge */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center font-black group-hover:bg-red-600 group-hover:text-white transition-colors">
                      <Home className="w-5 h-5" />
                    </div>
                    <div className="text-right">
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-black bg-slate-100 text-slate-800 border border-slate-200">
                        {unit.count} Member{unit.count !== 1 ? 's' : ''}
                      </span>
                      <p className="text-[11px] text-slate-500 font-bold mt-1">
                        {unit.percent}% of congregation
                      </p>
                    </div>
                  </div>

                  {/* WSF Center Title */}
                  <div>
                    <h4 className="font-black text-slate-950 text-base group-hover:text-red-600 transition-colors">
                      {unit.name} Center
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5 font-medium">
                      Winners Satellite Fellowship (WSF) Cell
                    </p>
                  </div>

                  {/* Congregation Percentage Progress Bar */}
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="bg-red-600 h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(unit.percent, unit.count > 0 ? 4 : 0)}%`
                      }}
                    />
                  </div>

                  {/* Demographics Pill Chips */}
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Male</p>
                      <p className="text-xs font-black text-slate-900">{unit.maleCount}</p>
                    </div>
                    <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Female</p>
                      <p className="text-xs font-black text-slate-900">{unit.femaleCount}</p>
                    </div>
                    <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Baptized</p>
                      <p className="text-xs font-black text-slate-900">{unit.baptizedCount}</p>
                    </div>
                  </div>

                  {/* Member Profiles Avatars Stack */}
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                      Assigned Cell Members
                    </p>
                    <MemberAvatarStack memberList={unit.members} />
                  </div>

                  {/* Actions & Roster Toggle */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleRoster(rosterKey)}
                      className="text-xs font-bold text-slate-700 hover:text-slate-900 flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition-colors"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>Hide Roster</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>View Roster ({unit.count})</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleUnitClick(unit.name)}
                      className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1 underline underline-offset-2"
                    >
                      <span>Directory</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Expanded In-Card Roster */}
                  {isExpanded && (
                    <div className="pt-3 border-t border-slate-200 space-y-2 max-h-60 overflow-y-auto pr-1">
                      {unit.members.length === 0 ? (
                        <p className="text-xs text-slate-400 italic py-2 text-center">
                          No members currently assigned to this WSF center.
                        </p>
                      ) : (
                        unit.members.map((m) => (
                          <div
                            key={m.id}
                            onClick={() => onNavigate('profile', m.id)}
                            className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2 truncate">
                              <div className="w-7 h-7 rounded-full bg-slate-200 overflow-hidden shrink-0 flex items-center justify-center text-[10px] font-bold text-slate-700">
                                {m.photoURL ? (
                                  <img src={m.photoURL} alt={m.fullName} className="w-full h-full object-cover" />
                                ) : (
                                  getInitialsAvatar(m.fullName)
                                )}
                              </div>
                              <div className="truncate">
                                <p className="text-xs font-bold text-slate-900 truncate">{m.fullName}</p>
                                <p className="text-[10px] text-slate-500 font-mono">
                                  {m.memberId} • {m.department || 'General Assembly'}
                                </p>
                              </div>
                            </div>
                            <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Confirm Reset All WSF Assignments Modal */}
      <ConfirmModal
        isOpen={showResetWSFModal}
        title="Reset All WSF Unit Assignments?"
        message="This action will clear the Winners Satellite Fellowship (WSF) unit assignment for ALL active and archived members in the database. Members and Super Admins will subsequently need to manually assign each member to their correct local WSF center. Are you sure you want to proceed?"
        confirmLabel="Yes, Reset All WSF"
        cancelLabel="Cancel"
        confirmVariant="danger"
        isLoading={isResettingWSF}
        onConfirm={handleConfirmResetWSF}
        onCancel={() => setShowResetWSFModal(false)}
      />
    </div>
  );
};
