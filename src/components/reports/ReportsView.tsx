import React from 'react';
import { useChurch } from '../../context/ChurchContext';
import { exportMembersToCSV, exportMembersListPDF } from '../../lib/pdfExport';
import {
  BarChart3,
  Download,
  Printer,
  Users,
  UserCheck,
  Building,
  Calendar,
  CheckCircle2,
  PieChart as PieChartIcon,
  TrendingUp,
  Sparkles
} from 'lucide-react';

interface ReportsViewProps {
  onNavigate: (view: string, memberId?: string) => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ onNavigate }) => {
  const { stats, members, settings } = useChurch();

  const total = stats.totalMembers || 1;
  const malePercent = Math.round((stats.maleMembers / total) * 100);
  const femalePercent = Math.round((stats.femaleMembers / total) * 100);

  // Marital Status counts
  const maritalCounts: Record<string, number> = {
    Single: 0,
    Married: 0,
    Widowed: 0,
    Divorced: 0,
  };
  members.forEach((m) => {
    const s = m.maritalStatus || 'Single';
    maritalCounts[s] = (maritalCounts[s] || 0) + 1;
  });

  const handleExportCSV = () => {
    exportMembersToCSV(members, `${settings.memberIdPrefix}_church_roster_complete.csv`);
  };

  const handleExportPDF = () => {
    exportMembersListPDF(members, settings, 'Official Church Membership Roster & Statistical Report');
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div id="reports-view-page" className="space-y-6 animate-fade-in pb-16 lg:pb-8">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 text-slate-900 shadow-sm border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 text-red-700 text-xs font-extrabold uppercase tracking-wider mb-2 border border-red-200">
            <BarChart3 className="w-3.5 h-3.5 text-red-600" />
            <span>Pastoral Analytics & Reporting</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-950 tracking-tight">
            Congregation Reports & Demographics
          </h2>
          <p className="text-sm text-slate-600 max-w-xl font-medium">
            Analyze church membership distribution, spiritual baptism records, age demographics, and export official PDF rosters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0 print:hidden">
          <button
            onClick={handlePrint}
            className="bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 font-bold px-3.5 py-2.5 rounded-xl text-xs sm:text-sm flex items-center gap-2 transition-colors active:scale-95"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>Print Report</span>
          </button>

          <button
            onClick={handleExportCSV}
            className="bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 font-bold px-3.5 py-2.5 rounded-xl text-xs sm:text-sm flex items-center gap-2 transition-colors active:scale-95"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={handleExportPDF}
            className="bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-md hover:shadow-lg shadow-red-600/25 transition-all tracking-tight active:scale-95"
          >
            <Download className="w-4 h-4" />
            <span>Export Official PDF</span>
          </button>
        </div>
      </div>

      {/* Grid of Key Numerical Demographics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
          <p className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Total Congregation</p>
          <p className="text-3xl font-black text-slate-900 mt-2 tracking-tight">{stats.totalMembers}</p>
          <p className="text-xs text-emerald-600 mt-1 font-bold">{stats.activeMembers} active members</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
          <p className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Water Baptized</p>
          <p className="text-3xl font-black text-blue-900 mt-2 tracking-tight">{stats.baptizedMembers}</p>
          <p className="text-xs text-blue-600 mt-1 font-bold">
            {Math.round((stats.baptizedMembers / total) * 100)}% of congregation
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
          <p className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Registered Ministries</p>
          <p className="text-3xl font-black text-amber-900 mt-2 tracking-tight">{settings.departments.length}</p>
          <p className="text-xs text-slate-500 mt-1 font-medium">Active ministry units</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
          <p className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">New In Current Month</p>
          <p className="text-3xl font-black text-indigo-900 mt-2 tracking-tight">{stats.newMembersThisMonth}</p>
          <p className="text-xs text-indigo-600 mt-1 font-bold">New convert / joiner intake</p>
        </div>
      </div>

      {/* Analytics Breakdown Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gender Demographics Card */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-500" />
              <span>Gender Distribution</span>
            </h3>
            <span className="text-xs font-semibold text-slate-500">{stats.totalMembers} total</span>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                <span>Male</span>
                <span className="text-blue-700">{stats.maleMembers} ({malePercent}%)</span>
              </div>
              <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                <div className="bg-blue-600 h-full rounded-full" style={{ width: `${malePercent}%` }} />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                <span>Female</span>
                <span className="text-pink-700">{stats.femaleMembers} ({femalePercent}%)</span>
              </div>
              <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                <div className="bg-pink-500 h-full rounded-full" style={{ width: `${femalePercent}%` }} />
              </div>
            </div>
          </div>
        </div>

        {/* Marital Status Card */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <PieChartIcon className="w-4 h-4 text-amber-500" />
              <span>Marital Status Breakdown</span>
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {Object.entries(maritalCounts).map(([status, count]) => {
              const p = Math.round((count / total) * 100);
              return (
                <div key={status} className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <p className="text-xs text-slate-500 font-bold uppercase">{status}</p>
                  <p className="text-lg font-extrabold text-slate-900 mt-1">{count}</p>
                  <p className="text-[11px] text-slate-400">{p}% of members</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Age Demographics Card */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-500" />
              <span>Age Demographics</span>
            </h3>
          </div>

          <div className="space-y-3">
            {Object.entries(stats.ageDistribution).map(([bracket, count]) => {
              const percent = Math.round((count / total) * 100);
              return (
                <div key={bracket} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span>{bracket} years old</span>
                    <span className="font-bold text-slate-900">{count} ({percent}%)</span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="bg-amber-500 h-full rounded-full"
                      style={{ width: `${Math.max(percent, 2)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Department Workforce Density Card */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building className="w-4 h-4 text-amber-500" />
              <span>Department Workforce Density</span>
            </h3>
          </div>

          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {Object.entries(stats.departmentDistribution).map(([dept, count]) => {
              const percent = Math.round((count / total) * 100);
              return (
                <div key={dept} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span className="truncate">{dept}</span>
                    <span className="font-bold text-slate-900 shrink-0 ml-2">{count} ({percent}%)</span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="bg-slate-800 h-full rounded-full"
                      style={{ width: `${Math.max(percent, 2)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
