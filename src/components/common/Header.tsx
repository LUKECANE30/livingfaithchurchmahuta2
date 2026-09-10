import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useChurch } from '../../context/ChurchContext';
import { LivingFaithLogo } from './LivingFaithLogo';
import { SuperAdminProfileModal } from '../admin/SuperAdminProfileModal';
import { OfflineSyncIndicator } from './OfflineSyncIndicator';
import { 
  Search, 
  Cake, 
  Shield, 
  ShieldCheck,
  Crown,
  LogOut, 
  User as UserIcon, 
  Menu, 
  ChevronDown, 
  Wifi, 
  WifiOff, 
  PlusCircle, 
  Sparkles,
  Lock
} from 'lucide-react';

interface HeaderProps {
  onOpenMobileMenu: () => void;
  onNavigate: (view: string, memberId?: string) => void;
  currentView: string;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenMobileMenu,
  onNavigate,
  currentView,
}) => {
  const { adminProfile, isSuperAdmin, isOnline, logout, loginDemo } = useAuth();
  const { settings, birthdaysToday, filters, setFilters } = useChurch();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showRoleSwitcher, setShowRoleSwitcher] = useState(false);
  const [showSuperAdminModal, setShowSuperAdminModal] = useState(false);

  return (
    <header 
      id="main-app-header"
      className="bg-white text-slate-900 border-b border-slate-200 sticky top-0 z-30 shadow-xs"
    >
      <div className="px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
        {/* Left: Mobile Menu Toggle & Church Brand */}
        <div className="flex items-center gap-3">
          <button
            id="mobile-menu-toggle-btn"
            onClick={onOpenMobileMenu}
            className="p-2 -ml-2 rounded-xl text-slate-700 hover:text-black hover:bg-slate-100 lg:hidden focus:outline-none focus:ring-2 focus:ring-red-600"
            aria-label="Open navigation menu"
          >
            <Menu className="w-6 h-6" />
          </button>

          <div 
            className="flex items-center gap-3 cursor-pointer select-none"
            onClick={() => onNavigate('dashboard')}
          >
            <div className="w-11 h-11 flex items-center justify-center bg-transparent shrink-0">
              <LivingFaithLogo className="w-10 h-10 drop-shadow-sm hover:scale-105 transition-transform" variant="dark" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-950 line-clamp-1">
                {settings.churchName || 'LIVING FAITH CHURCH MAHUTA, KADUNA'}
              </h1>
              <div className="flex items-center gap-2 mt-0.5 hidden sm:flex">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-red-600 bg-red-50 px-2 py-0.5 rounded border border-red-200">
                  Member Portal
                </span>
                <span className="text-[11px] font-mono font-bold text-slate-500">
                  ID Prefix: {settings.memberIdPrefix || 'LFCM'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Center: Global Search Bar */}
        <div className="hidden md:flex flex-1 max-w-md mx-4">
          <div className="relative w-full">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              id="global-search-input"
              value={filters.searchQuery}
              onChange={(e) => {
                setFilters((prev) => ({ ...prev, searchQuery: e.target.value }));
                if (currentView !== 'members') {
                  onNavigate('members');
                }
              }}
              placeholder="Search member by name, ID (e.g. LFCM-000001), phone or department..."
              className="w-full bg-slate-50 text-sm font-medium text-slate-900 placeholder-slate-400 pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-red-600 focus:bg-white focus:border-red-600 transition-all shadow-xs"
            />
          </div>
        </div>

        {/* Right: Quick Actions & Admin Profile */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Quick Add Member Button */}
          <button
            id="header-quick-add-btn"
            onClick={() => onNavigate('add_member')}
            className="hidden sm:flex items-center gap-2 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold px-3.5 py-2 rounded-xl text-sm shadow-md hover:shadow-lg shadow-red-600/20 transition-all active:scale-95 tracking-tight"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add Member</span>
          </button>

          {/* Birthday Alert Notification Icon */}
          <button
            id="header-birthday-badge-btn"
            onClick={() => onNavigate('birthdays')}
            className="relative p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition-colors"
            title={`${birthdaysToday.length} Birthdays Today`}
          >
            <Cake className="w-5 h-5 text-red-600" />
            {birthdaysToday.length > 0 && (
              <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-600 text-white rounded-full text-xs font-black flex items-center justify-center shadow-md">
                {birthdaysToday.length}
              </span>
            )}
          </button>

          {/* Offline-First Sync Hub Badge */}
          <OfflineSyncIndicator />

          {/* User Profile Dropdown */}
          <div className="relative">
            <button
              id="admin-profile-menu-btn"
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-2.5 p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors text-left"
            >
              {adminProfile?.photoURL ? (
                <img
                  src={adminProfile.photoURL}
                  alt={adminProfile.displayName || 'Administrator'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-lg object-cover border border-slate-300 shadow-xs"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-red-600 text-white flex items-center justify-center font-black text-xs shadow-xs">
                  {adminProfile?.displayName ? adminProfile.displayName.charAt(0).toUpperCase() : 'A'}
                </div>
              )}
              <div className="hidden xl:block text-xs">
                <p className="font-bold text-slate-900 line-clamp-1 leading-tight">
                  {adminProfile?.displayName || 'Church Administrator'}
                </p>
                <p className="text-red-600 capitalize text-[10px] font-extrabold tracking-wider flex items-center gap-1">
                  <Shield className="w-2.5 h-2.5" />
                  {isSuperAdmin ? 'Super Admin' : 'Admin'}
                </p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 hidden sm:block" />
            </button>

            {/* Dropdown Menu */}
            {showProfileMenu && (
              <div 
                id="admin-dropdown-menu"
                className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl py-2 z-50 animate-fade-in text-slate-900"
              >
                <div className="px-4 py-3 border-b border-slate-100">
                  <p className="text-sm font-bold text-slate-950">{adminProfile?.displayName}</p>
                  <p className="text-xs text-slate-500 truncate">{adminProfile?.email}</p>
                  <div className="mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-red-50 text-red-600 border border-red-200 text-[11px] font-semibold">
                    <Shield className="w-3 h-3" />
                    <span className="capitalize">{adminProfile?.role?.replace('_', ' ') || 'Admin'}</span>
                  </div>
                </div>

                <div className="py-1">
                  <button
                    id="open-admin-profile-modal-btn"
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowSuperAdminModal(true);
                    }}
                    className={`w-full text-left px-4 py-2.5 text-xs flex items-center justify-between font-bold border-y ${
                      isSuperAdmin 
                        ? 'text-amber-900 bg-amber-50/70 hover:bg-amber-100 border-amber-200/60' 
                        : 'text-slate-800 bg-slate-50/90 hover:bg-slate-100 border-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {isSuperAdmin ? (
                        <Crown className="w-4 h-4 text-amber-600" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 text-red-600" />
                      )}
                      {isSuperAdmin ? 'Super Admin Profile & Roles' : 'Admin Profile & Activity'}
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-black ${
                      isSuperAdmin ? 'bg-amber-200 text-amber-900' : 'bg-red-100 text-red-800'
                    }`}>
                      {isSuperAdmin ? 'Manage' : 'View'}
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      onNavigate('administrators');
                    }}
                    className="w-full text-left px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 hover:text-black flex items-center justify-between font-medium"
                  >
                    <span className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-red-600" />
                      Administrator Access Console
                    </span>
                    <span className="text-[10px] text-slate-400 font-semibold">
                      {isSuperAdmin ? 'Manage' : 'Roster'}
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowRoleSwitcher(!showRoleSwitcher);
                    }}
                    className="w-full text-left px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 hover:text-black flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-red-600" />
                      Switch Role (Demo Mode)
                    </span>
                    <span className="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-600 font-semibold">Quick Test</span>
                  </button>

                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      onNavigate('settings');
                    }}
                    className="w-full text-left px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 hover:text-black flex items-center gap-2"
                  >
                    <Lock className="w-4 h-4 text-slate-400" />
                    Church Settings
                  </button>
                </div>

                <div className="pt-1 border-t border-slate-100">
                  <button
                    id="admin-logout-btn"
                    onClick={() => {
                      setShowProfileMenu(false);
                      logout();
                    }}
                    className="w-full text-left px-4 py-2 text-xs text-red-600 hover:bg-red-50 flex items-center gap-2 font-bold"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out Administrator
                  </button>
                </div>
              </div>
            )}

            {/* Quick Role Switcher Modal / Popover */}
            {showRoleSwitcher && (
              <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl p-3 z-50 animate-fade-in">
                <p className="text-xs font-bold text-red-600 mb-2">Switch Admin Access Role:</p>
                <div className="space-y-1.5">
                  <button
                    onClick={() => {
                      loginDemo('super_admin');
                      setShowRoleSwitcher(false);
                    }}
                    className={`w-full text-left p-2 rounded-xl text-xs flex items-center justify-between ${
                      isSuperAdmin ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-slate-50 text-slate-800 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    <div>
                      <p className="font-bold">Super Admin</p>
                      <p className="text-[10px] text-slate-500">Full access: Delete, Settings, Admins</p>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      loginDemo('admin');
                      setShowRoleSwitcher(false);
                    }}
                    className={`w-full text-left p-2 rounded-xl text-xs flex items-center justify-between ${
                      !isSuperAdmin ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-slate-50 text-slate-800 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    <div>
                      <p className="font-bold">Standard Admin</p>
                      <p className="text-[10px] text-slate-500">Add/Edit/View, restricted settings</p>
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Super Admin Profile & Access Modal */}
      <SuperAdminProfileModal
        isOpen={showSuperAdminModal}
        onClose={() => setShowSuperAdminModal(false)}
        onNavigateToConsole={() => {
          setShowSuperAdminModal(false);
          onNavigate('administrators');
        }}
        onNavigateMember={(memberId) => {
          setShowSuperAdminModal(false);
          onNavigate('profile', memberId);
        }}
      />
    </header>
  );
};
