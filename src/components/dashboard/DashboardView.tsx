import React from 'react';
import { useChurch } from '../../context/ChurchContext';
import { useAuth } from '../../context/AuthContext';
import {
  Users,
  UserCheck,
  Camera,
  Cake,
  UserPlus,
  ArrowRight,
  Sparkles,
  Phone,
  Calendar,
  Building,
  BarChart,
  ShieldAlert,
  Download,
  Award,
  Home
} from 'lucide-react';
import { getInitialsAvatar } from '../../lib/imageUtils';

interface DashboardViewProps {
  onNavigate: (view: string, memberId?: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const { stats, members, birthdaysToday, birthdaysThisWeek, birthdaysThisMonth, allUpcomingBirthdays, settings } = useChurch();
  const { isSuperAdmin, adminProfile } = useAuth();

  const total = stats.totalMembers || 1;
  const malePercent = Math.round((stats.maleMembers / total) * 100);
  const femalePercent = Math.round((stats.femaleMembers / total) * 100);
  const photoPercent = Math.round((stats.membersWithPhotos / total) * 100);
  const baptizedPercent = Math.round((stats.baptizedMembers / total) * 100);

  const topDepartments = Object.entries(stats.departmentDistribution)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const recentMembers = members.slice(0, 5);

  return (
    <div id="dashboard-view-container" className="space-y-6 animate-fade-in pb-16 lg:pb-8">
      {/* Welcome Banner */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 text-slate-900 shadow-sm border border-slate-200 relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-gradient-to-l from-red-500/5 to-transparent pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5 text-red-600" />
              <span>Church Administration Portal</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-tight">
              {settings.churchName || 'LIVING FAITH CHURCH MAHUTA, KADUNA'}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 max-w-2xl">
              Welcome back, <span className="text-red-600 font-bold">{adminProfile?.displayName || 'Administrator'}</span>. All membership records and Firebase real-time sync are active.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              id="dashboard-register-member-btn"
              onClick={() => onNavigate('add_member')}
              className="bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold px-5 py-2.5 rounded-xl text-sm shadow-md hover:shadow-lg shadow-red-600/25 transition-all flex items-center gap-2 active:scale-95"
            >
              <UserPlus className="w-4 h-4" />
              <span>Register Member</span>
            </button>

            <button
              onClick={() => onNavigate('members')}
              className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-4 py-2.5 rounded-xl text-sm border border-slate-200 transition-colors flex items-center gap-2"
            >
              <Users className="w-4 h-4 text-slate-600" />
              <span>View Directory</span>
            </button>
          </div>
        </div>
      </div>

      {/* Birthday Banner Notice if today */}
      {birthdaysToday.length > 0 && (
        <div 
          id="dashboard-birthday-alert-box"
          onClick={() => onNavigate('birthdays')}
          className="bg-gradient-to-r from-red-500/10 via-red-500/5 to-red-500/10 border border-red-500/30 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4 cursor-pointer hover:border-red-500/50 transition-all shadow-sm"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-md">
              <Cake className="w-6 h-6 animate-bounce" />
            </div>
            <div>
              <p className="text-sm font-bold text-neutral-950">
                🎉 {birthdaysToday.length} Church Member{birthdaysToday.length > 1 ? 's' : ''} Celebrating Birthday Today!
              </p>
              <p className="text-xs text-neutral-600">
                {birthdaysToday.map((m) => `${m.fullName} (Age ${m.age})`).join(', ')}. Click to send celebratory greetings.
              </p>
            </div>
          </div>
          <ArrowRight className="w-5 h-5 text-red-600 shrink-0" />
        </div>
      )}

      {/* Key Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Total Members */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-600">Total Members</span>
            <div className="w-8 h-8 rounded-xl bg-black text-white flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-black tracking-tight">
            {stats.totalMembers}
          </div>
          <p className="text-[11px] font-bold text-red-600 mt-1 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
            {stats.activeMembers} Active
          </p>
        </div>

        {/* Male Members */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-600">Male</span>
            <div className="w-8 h-8 rounded-xl bg-neutral-100 text-neutral-900 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-neutral-950 tracking-tight">
            {stats.maleMembers}
          </div>
          <p className="text-[11px] font-bold text-neutral-600 mt-1">
            {malePercent}% of congregation
          </p>
        </div>

        {/* Female Members */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-600">Female</span>
            <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-red-950 tracking-tight">
            {stats.femaleMembers}
          </div>
          <p className="text-[11px] font-bold text-neutral-600 mt-1">
            {femalePercent}% of congregation
          </p>
        </div>

        {/* New This Month */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-600">New Intake</span>
            <div className="w-8 h-8 rounded-xl bg-red-100 text-red-700 flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-red-700 tracking-tight">
            {stats.newMembersThisMonth}
          </div>
          <p className="text-[11px] font-bold text-neutral-600 mt-1">
            Current month
          </p>
        </div>

        {/* Members with Photos */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-600">Photos</span>
            <div className="w-8 h-8 rounded-xl bg-neutral-100 text-black flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-neutral-900 tracking-tight">
            {stats.membersWithPhotos}
          </div>
          <p className="text-[11px] font-bold text-neutral-600 mt-1">
            {photoPercent}% verified
          </p>
        </div>

        {/* Upcoming Birthdays */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-600">Birthdays (7d)</span>
            <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <Cake className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-red-700 tracking-tight">
            {birthdaysThisWeek.length}
          </div>
          <p className="text-[11px] font-bold text-neutral-600 mt-1">
            Next 7 days
          </p>
        </div>
      </div>

      {/* Main Analytics Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Demographics & Ministries */}
        <div className="lg:col-span-2 space-y-6">
          {/* Gender & Spiritual Breakdown */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-black">Congregation Demographics</h3>
                <p className="text-xs text-neutral-500">Gender & Spiritual baptism health</p>
              </div>
              <button 
                onClick={() => onNavigate('reports')}
                className="text-xs font-semibold text-red-600 hover:text-red-700 flex items-center gap-1"
              >
                Detailed Reports <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Gender bar visualizer */}
            <div className="space-y-2 mb-6">
              <div className="flex justify-between text-xs font-semibold text-neutral-800">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-black inline-block" /> Male ({stats.maleMembers}) - {malePercent}%
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-red-600 inline-block" /> Female ({stats.femaleMembers}) - {femalePercent}%
                </span>
              </div>
              <div className="h-4 w-full bg-slate-100 rounded-full overflow-hidden flex shadow-inner">
                <div 
                  style={{ width: `${malePercent}%` }} 
                  className="bg-black h-full transition-all duration-500" 
                  title={`Male: ${stats.maleMembers}`}
                />
                <div 
                  style={{ width: `${femalePercent}%` }} 
                  className="bg-red-600 h-full transition-all duration-500" 
                  title={`Female: ${stats.femaleMembers}`}
                />
              </div>
            </div>

            {/* Age groups bars */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                Age Distribution
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {Object.entries(stats.ageDistribution).map(([bracket, count]) => {
                  const percent = Math.round((count / total) * 100);
                  return (
                    <div key={bracket} className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                      <p className="text-xs text-neutral-600 font-medium">{bracket} yrs</p>
                      <p className="text-lg font-bold text-black mt-1">{count}</p>
                      <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                        <div 
                          className="bg-red-600 h-full rounded-full" 
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                      <p className="text-[10px] text-neutral-500 mt-1">{percent}%</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Top Departments */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-black">Ministries & Departments</h3>
                <p className="text-xs text-neutral-500">Distribution of workforce & units</p>
              </div>
              <button 
                onClick={() => onNavigate('departments')}
                className="text-xs font-semibold text-red-600 hover:text-red-700 flex items-center gap-1"
              >
                View All Ministries <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-3">
              {topDepartments.map(([dept, count]) => {
                const percent = Math.round((count / total) * 100);
                return (
                  <div key={dept} className="space-y-1">
                    <div className="flex justify-between text-xs font-medium text-neutral-800">
                      <span className="line-clamp-1 capitalize font-semibold">{dept}</span>
                      <span className="font-bold text-black shrink-0 ml-2">{count} members ({percent}%)</span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div 
                        className="bg-gradient-to-r from-black to-red-600 h-full rounded-full"
                        style={{ width: `${Math.max(percent, 4)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 1 Col: Birthdays & Recent Members */}
        <div className="space-y-6">
          {/* Upcoming Birthdays Widget */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
                  <Cake className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-black">Upcoming Birthdays</h3>
                  <p className="text-[11px] text-neutral-500">Celebrants this month</p>
                </div>
              </div>
              <button
                onClick={() => onNavigate('birthdays')}
                className="text-xs text-red-600 font-semibold hover:text-red-700"
              >
                View All
              </button>
            </div>

            <div className="space-y-3">
              {(birthdaysThisWeek.length > 0 ? birthdaysThisWeek : allUpcomingBirthdays).length === 0 ? (
                <p className="text-xs text-neutral-400 text-center py-4 italic">
                  No member birthdays recorded yet.
                </p>
              ) : (
                (birthdaysThisWeek.length > 0 ? birthdaysThisWeek : allUpcomingBirthdays).slice(0, 4).map((m) => (
                  <div
                    key={m.id}
                    onClick={() => onNavigate('profile', m.memberId)}
                    className="flex items-center justify-between p-2.5 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer border border-slate-100"
                  >
                    <div className="flex items-center gap-3">
                      {m.photoURL ? (
                        <img
                          src={m.photoURL}
                          alt={m.fullName}
                          className="w-10 h-10 rounded-xl object-cover border border-slate-200"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-red-100 text-red-800 font-bold text-xs flex items-center justify-center">
                          {getInitialsAvatar(m.fullName)}
                        </div>
                      )}
                      <div>
                        <p className="text-xs font-bold text-black line-clamp-1">{m.fullName}</p>
                        <p className="text-[11px] text-neutral-500 flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-red-600" />
                          <span>{m.formattedBirthday}</span>
                          <span className="font-semibold text-red-600">• Turning {m.age}</span>
                        </p>
                      </div>
                    </div>

                    <a
                      href={`tel:${m.phoneNumber}`}
                      onClick={(e) => e.stopPropagation()}
                      className="p-2 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                      title={`Call ${m.phoneNumber}`}
                    >
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Quick Action Shortcuts */}
          <div className="bg-white rounded-2xl p-5 text-slate-900 shadow-sm border border-slate-200">
            <h4 className="text-xs font-bold uppercase tracking-wider text-red-600 mb-3">
              Administrative Quick Actions
            </h4>
            <div className="space-y-2">
              <button
                onClick={() => onNavigate('add_member')}
                className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 flex items-center justify-between transition-colors border border-slate-200"
              >
                <span className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-red-600" />
                  New Member Registration
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                onClick={() => onNavigate('reports')}
                className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 flex items-center justify-between transition-colors border border-slate-200"
              >
                <span className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-emerald-600" />
                  Export Member CSV / Reports
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                onClick={() => onNavigate('departments')}
                className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 flex items-center justify-between transition-colors border border-slate-200"
              >
                <span className="flex items-center gap-2">
                  <Home className="w-4 h-4 text-red-600" />
                  WSF Cell Centers & Manual Assignment
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {stats.unassignedWsf > 0 && (
                <button
                  onClick={() => onNavigate('departments')}
                  className="w-full text-left p-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-xs font-bold text-amber-900 flex items-center justify-between transition-colors border border-amber-200"
                >
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                    <span>{stats.unassignedWsf} Members Need WSF Assignment</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-700" />
                </button>
              )}

              {isSuperAdmin && (
                <button
                  onClick={() => onNavigate('settings')}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 flex items-center justify-between transition-colors border border-slate-200"
                >
                  <span className="flex items-center gap-2">
                    <Building className="w-4 h-4 text-red-600" />
                    Configure Church Prefix & Units
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
