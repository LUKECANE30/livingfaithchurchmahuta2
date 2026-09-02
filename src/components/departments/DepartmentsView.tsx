import React, { useState } from 'react';
import { useChurch } from '../../context/ChurchContext';
import { useAuth } from '../../context/AuthContext';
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
  MapPin
} from 'lucide-react';

interface DepartmentsViewProps {
  onNavigate: (view: string, memberId?: string) => void;
}

export const DepartmentsView: React.FC<DepartmentsViewProps> = ({ onNavigate }) => {
  const { settings, stats, members, setFilters, saveChurchSettings, showToast } = useChurch();
  const { isSuperAdmin } = useAuth();

  const [newDepartment, setNewDepartment] = useState<string>('');
  const [newUnit, setNewUnit] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'departments' | 'units'>('departments');

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDepartment.trim()) return;
    if (settings.departments.includes(newDepartment.trim())) {
      showToast('error', 'Department already exists.');
      return;
    }

    const updated = [...settings.departments, newDepartment.trim()];
    await saveChurchSettings({ departments: updated });
    setNewDepartment('');
    showToast('success', `Added "${newDepartment.trim()}" to Church Departments.`);
  };

  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUnit.trim()) return;
    if (settings.units.includes(newUnit.trim())) {
      showToast('error', 'WSF Cell Fellowship already exists.');
      return;
    }

    const updated = [...settings.units, newUnit.trim()];
    await saveChurchSettings({ units: updated });
    setNewUnit('');
    showToast('success', `Added "${newUnit.trim()}" to Winners Satellite Fellowship (WSF).`);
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
      searchQuery: unitName,
    }));
    onNavigate('members');
  };

  return (
    <div id="departments-view-page" className="space-y-6 animate-fade-in pb-16 lg:pb-8">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 text-slate-900 shadow-sm border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 text-red-700 text-xs font-extrabold uppercase tracking-wider mb-2 border border-red-200">
            <Building2 className="w-3.5 h-3.5 text-red-600" />
            <span>Ministry & WSF Cell Administration</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-950 tracking-tight">
            Departments & Winners Satellite Fellowship
          </h2>
          <p className="text-sm text-slate-600 max-w-xl font-medium">
            Organize congregation members into functional ministry units, service wings, and Winners Satellite Fellowship (WSF) cell centers.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-center min-w-[100px]">
            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Departments</p>
            <p className="text-2xl font-extrabold text-red-600">{settings.departments.length}</p>
          </div>
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-center min-w-[100px]">
            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">WSF Centers</p>
            <p className="text-2xl font-extrabold text-slate-950">{settings.units.length}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          onClick={() => setActiveTab('departments')}
          className={`pb-3 px-4 text-sm font-bold border-b-2 flex items-center gap-2 transition-all ${
            activeTab === 'departments'
              ? 'border-red-600 text-red-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 className="w-4 h-4 text-red-600" />
          <span>Church Departments ({settings.departments.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('units')}
          className={`pb-3 px-4 text-sm font-bold border-b-2 flex items-center gap-2 transition-all ${
            activeTab === 'units'
              ? 'border-red-600 text-red-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Home className="w-4 h-4 text-red-600" />
          <span>Winners Satellite Fellowship ({settings.units.length})</span>
        </button>
      </div>

      {/* Departments Tab Content */}
      {activeTab === 'departments' && (
        <div className="space-y-6">
          {/* Add department form for super admin */}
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

          {/* Department Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {settings.departments.map((dept) => {
              const count = stats.departmentDistribution[dept] || 0;
              const total = stats.totalMembers || 1;
              const percent = Math.round((count / total) * 100);

              return (
                <div
                  key={dept}
                  onClick={() => handleDepartmentClick(dept)}
                  className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md hover:border-red-400 transition-all cursor-pointer space-y-3 group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center font-bold">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                      {count} Member{count !== 1 ? 's' : ''}
                    </span>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-900 group-hover:text-red-600 transition-colors capitalize">
                      {dept}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">{percent}% of congregation</p>
                  </div>

                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="bg-red-600 h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.max(percent, 3)}%` }}
                    />
                  </div>

                  <div className="pt-2 flex items-center justify-between text-xs font-semibold text-red-600">
                    <span>View Members</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Units Tab Content (Winners Satellite Fellowship) */}
      {activeTab === 'units' && (
        <div className="space-y-6">
          {/* Add unit form for super admin */}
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

          {/* Units Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {settings.units.map((unit) => {
              const count = members.filter((m) => m.unit?.toLowerCase() === unit.toLowerCase() || m.unit === unit).length;

              return (
                <div
                  key={unit}
                  onClick={() => handleUnitClick(unit)}
                  className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md hover:border-red-400 transition-all cursor-pointer space-y-3 group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center font-bold">
                      <Home className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                      {count} Member{count !== 1 ? 's' : ''}
                    </span>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-900 group-hover:text-red-600 transition-colors text-base">
                      {unit}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">Winners Satellite Fellowship Center</p>
                  </div>

                  <div className="pt-2 flex items-center justify-between text-xs font-semibold text-red-600">
                    <span>View WSF Members</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
