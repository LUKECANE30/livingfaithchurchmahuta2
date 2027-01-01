import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useChurch } from '../../context/ChurchContext';
import { LivingFaithLogo } from './LivingFaithLogo';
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
  X,
  ChevronRight
} from 'lucide-react';

interface MobileNavProps {
  isOpen: boolean;
  onClose: () => void;
  currentView: string;
  onNavigate: (view: string) => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  isOpen,
  onClose,
  currentView,
  onNavigate,
}) => {
  const { isSuperAdmin, logout, adminProfile } = useAuth();
  const { settings, members, birthdaysToday } = useChurch();

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, badge: null, superAdminOnly: false },
    { id: 'members', label: 'Members Directory', icon: Users, badge: members.length, superAdminOnly: false },
    { id: 'add_member', label: 'Add New Member', icon: UserPlus, badge: null, superAdminOnly: false },
    { id: 'birthdays', label: 'Birthday System', icon: Cake, badge: birthdaysToday.length > 0 ? `${birthdaysToday.length} today` : null, superAdminOnly: false },
    { id: 'departments', label: 'Departments & WSF', icon: Building2, badge: null, superAdminOnly: false },
    { id: 'reports', label: 'Reports & Analytics', icon: BarChart3, badge: null, superAdminOnly: false },
    { id: 'administrators', label: 'Administrator Access', icon: ShieldCheck, badge: null, superAdminOnly: false },
    { id: 'settings', label: 'Church Settings', icon: Settings, badge: null, superAdminOnly: false },
    { id: 'audit_logs', label: 'Security Audit Logs', icon: History, badge: null, superAdminOnly: false },
  ];

  return (
    <>
      {/* Mobile Drawer Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={onClose}
        />
      )}

      {/* Mobile Drawer Panel */}
      <div
        id="mobile-nav-drawer"
        className={`fixed top-0 left-0 bottom-0 w-4/5 max-w-xs bg-white text-slate-900 z-50 flex flex-col justify-between transform transition-transform duration-300 ease-in-out lg:hidden border-r border-slate-200 shadow-2xl ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 flex items-center justify-center bg-transparent shrink-0">
              <LivingFaithLogo className="w-9 h-9" variant="dark" />
            </div>
            <div>
              <p className="text-sm font-black text-slate-950 line-clamp-1 tracking-tight">
                {settings.churchName || 'LIVING FAITH CHURCH MAHUTA, KADUNA'}
              </p>
              <p className="text-[10px] text-red-600 font-extrabold uppercase tracking-wider">Administrator</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Links */}
        <div className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            if (item.superAdminOnly && !isSuperAdmin) return null;
            const isActive = currentView === item.id;
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                onClick={() => {
                  onNavigate(item.id);
                  onClose();
                }}
                className={`w-full flex items-center justify-between p-3 rounded-xl text-sm font-semibold tracking-tight transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-red-600 to-red-700 text-white font-extrabold shadow-md'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-5 h-5 ${isActive ? 'text-white stroke-[2.5]' : 'text-slate-500'}`} />
                  <span>{item.label}</span>
                </div>
                {item.badge ? (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold border border-slate-200">
                    {item.badge}
                  </span>
                ) : (
                  <ChevronRight className="w-4 h-4 opacity-40" />
                )}
              </button>
            );
          })}
        </div>

        {/* Footer info & Logout */}
        <div className="p-4 border-t border-slate-200 bg-slate-50">
          <div className="text-xs text-slate-600 mb-3">
            <p className="font-bold text-slate-950">{adminProfile?.displayName}</p>
            <p className="text-[11px] text-red-600 capitalize font-medium">{adminProfile?.role?.replace('_', ' ')}</p>
          </div>
          <button
            onClick={() => {
              onClose();
              logout();
            }}
            className="w-full flex items-center justify-center gap-2 p-2.5 rounded-xl text-sm font-bold text-red-600 bg-red-50 hover:bg-red-100 transition-colors border border-red-200"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Bottom Sticky Mobile Navigation Bar */}
      <div 
        id="mobile-bottom-bar"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 py-2 flex items-center justify-around shadow-xl text-slate-600"
      >
        <button
          onClick={() => onNavigate('dashboard')}
          className={`flex flex-col items-center gap-1 p-1 text-xs font-medium ${
            currentView === 'dashboard' ? 'text-red-600 font-extrabold' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span>Home</span>
        </button>

        <button
          onClick={() => onNavigate('members')}
          className={`flex flex-col items-center gap-1 p-1 text-xs font-medium ${
            currentView === 'members' || currentView === 'profile' ? 'text-red-600 font-extrabold' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <Users className="w-5 h-5" />
          <span>Members</span>
        </button>

        <button
          onClick={() => onNavigate('add_member')}
          className="flex flex-col items-center -mt-5"
        >
          <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-red-600 to-red-700 text-white flex items-center justify-center shadow-lg shadow-red-600/30 border-2 border-white active:scale-95 transition-transform">
            <UserPlus className="w-6 h-6" />
          </div>
          <span className="text-[10px] font-bold text-red-600 mt-1">Add</span>
        </button>

        <button
          onClick={() => onNavigate('birthdays')}
          className={`flex flex-col items-center gap-1 p-1 text-xs font-medium relative ${
            currentView === 'birthdays' ? 'text-red-600 font-extrabold' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <Cake className="w-5 h-5" />
          <span>Birthdays</span>
          {birthdaysToday.length > 0 && (
            <span className="absolute top-0 right-1 w-2 h-2 rounded-full bg-red-600 animate-ping" />
          )}
        </button>

        <button
          onClick={() => onNavigate('reports')}
          className={`flex flex-col items-center gap-1 p-1 text-xs font-medium ${
            currentView === 'reports' ? 'text-red-600 font-extrabold' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <BarChart3 className="w-5 h-5" />
          <span>Reports</span>
        </button>
      </div>
    </>
  );
};
