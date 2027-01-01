import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useChurch } from '../../context/ChurchContext';
import {
  LayoutDashboard,
  Users,
  UserPlus,
  Cake,
  Building2,
  BarChart3,
  ShieldCheck,
  Settings,
  History,
  LogOut,
  Sparkles
} from 'lucide-react';

interface SidebarProps {
  currentView: string;
  onNavigate: (view: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ currentView, onNavigate }) => {
  const { isSuperAdmin, logout, adminProfile } = useAuth();
  const { members, birthdaysToday } = useChurch();

  const navItems = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      badge: null,
      superAdminOnly: false
    },
    {
      id: 'members',
      label: 'Members',
      icon: Users,
      badge: members.length,
      superAdminOnly: false
    },
    {
      id: 'add_member',
      label: 'Add Member',
      icon: UserPlus,
      badge: null,
      superAdminOnly: false
    },
    {
      id: 'birthdays',
      label: 'Birthdays',
      icon: Cake,
      badge: birthdaysToday.length > 0 ? `${birthdaysToday.length} today` : null,
      badgeColor: 'bg-rose-500 text-white',
      superAdminOnly: false
    },
    {
      id: 'departments',
      label: 'Departments & WSF',
      icon: Building2,
      badge: null,
      superAdminOnly: false
    },
    {
      id: 'reports',
      label: 'Reports & Analytics',
      icon: BarChart3,
      badge: null,
      superAdminOnly: false
    },
    {
      id: 'administrators',
      label: 'Administrators',
      icon: ShieldCheck,
      badge: isSuperAdmin ? 'Super' : 'Roster',
      badgeColor: isSuperAdmin ? 'bg-red-600 text-white font-bold' : 'bg-slate-100 text-slate-700 font-bold border border-slate-200',
      superAdminOnly: false
    },
    {
      id: 'settings',
      label: 'Church Settings',
      icon: Settings,
      badge: isSuperAdmin ? null : 'View',
      badgeColor: 'bg-slate-100 text-slate-600 text-[10px] font-bold border border-slate-200',
      superAdminOnly: false
    },
    {
      id: 'audit_logs',
      label: 'Audit Logs',
      icon: History,
      badge: null,
      superAdminOnly: false
    }
  ];

  return (
    <aside 
      id="main-desktop-sidebar"
      className="hidden lg:flex flex-col w-64 bg-white border-r border-slate-200 shrink-0 select-none"
    >
      <div className="flex-1 py-5 px-3 space-y-1.5 overflow-y-auto">
        <div className="px-3 pb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
          Church Administration
        </div>

        {navItems.map((item) => {
          const isActive = currentView === item.id;
          const Icon = item.icon;

          if (item.superAdminOnly && !isSuperAdmin) {
            return null; // Restricted to super admins
          }

          return (
            <button
              key={item.id}
              id={`nav-${item.id}-btn`}
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold tracking-tight transition-all ${
                isActive
                  ? 'bg-gradient-to-r from-red-600 to-red-700 text-white font-extrabold shadow-md shadow-red-600/25'
                  : 'text-slate-700 hover:text-slate-950 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={`w-5 h-5 shrink-0 ${
                    isActive ? 'text-white stroke-[2.5]' : 'text-slate-500'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </div>

              {item.badge !== null && item.badge !== undefined && (
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-black ${
                    isActive
                      ? 'bg-black/30 text-white border border-white/20'
                      : item.badgeColor || 'bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Role & Footer Status */}
      <div className="p-4 border-t border-slate-200 bg-slate-50">
        <div className="bg-white rounded-xl p-3 border border-slate-200 mb-3 shadow-xs">
          <div className="flex items-center gap-2 mb-1">
            <Sparkles className="w-3.5 h-3.5 text-red-600" />
            <span className="text-[11px] font-extrabold text-red-600 uppercase tracking-wide">
              Firebase Synced
            </span>
          </div>
          <p className="text-[11px] text-slate-500 leading-tight">
            Security Rules: Active & enforced. Role: <span className="font-semibold text-slate-800 capitalize">{adminProfile?.role?.replace('_', ' ') || 'Admin'}</span>
          </p>
        </div>

        <button
          id="sidebar-logout-btn"
          onClick={() => logout()}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:text-red-700 hover:bg-red-50 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out Admin</span>
        </button>
      </div>
    </aside>
  );
};
