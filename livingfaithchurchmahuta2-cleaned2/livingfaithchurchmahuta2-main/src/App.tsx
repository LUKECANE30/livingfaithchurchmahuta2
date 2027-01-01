import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ChurchProvider } from './context/ChurchContext';
import { Header } from './components/common/Header';
import { Sidebar } from './components/common/Sidebar';
import { MobileNav } from './components/common/MobileNav';
import { OfflineBanner } from './components/common/OfflineBanner';
import { ToastContainer } from './components/common/ToastContainer';
import { LoginView } from './components/auth/LoginView';
import { MemberPortal } from './components/auth/MemberPortal';

import { DashboardView } from './components/dashboard/DashboardView';
import { MemberList } from './components/members/MemberList';
import { MemberForm } from './components/members/MemberForm';
import { MemberProfile } from './components/members/MemberProfile';
import { BirthdaysView } from './components/birthdays/BirthdaysView';
import { DepartmentsView } from './components/departments/DepartmentsView';
import { ReportsView } from './components/reports/ReportsView';
import { AdministratorsView } from './components/admin/AdministratorsView';
import { SettingsView } from './components/settings/SettingsView';
import { AuditLogsView } from './components/audit/AuditLogsView';

const MainLayout: React.FC = () => {
  const { user, isAdmin, loading } = useAuth();
  const [currentView, setCurrentView] = useState<string>('dashboard');
  const [selectedMemberId, setSelectedMemberId] = useState<string | undefined>(undefined);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  const handleNavigate = (view: string, memberId?: string) => {
    setCurrentView(view);
    setSelectedMemberId(memberId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">Loading...</div>;
  }

  if (!user) {
    return (
      <>
        <LoginView />
        <ToastContainer />
      </>
    );
  }

  if (!isAdmin) {
    return <MemberPortal />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900 font-sans antialiased">
      {/* Offline Banner for Low-bandwidth / intermittent connectivity */}
      <OfflineBanner />

      {/* Main Top Header */}
      <Header
        currentView={currentView}
        onNavigate={handleNavigate}
        onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Desktop Left Sidebar */}
        <Sidebar currentView={currentView} onNavigate={handleNavigate} />

        {/* Mobile Navigation Drawer & Bottom Tabs */}
        <MobileNav
          isOpen={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
          currentView={currentView}
          onNavigate={handleNavigate}
        />

        {/* Scrollable View Container */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-slate-50">
          <div className="max-w-7xl mx-auto">
            {currentView === 'dashboard' && <DashboardView onNavigate={handleNavigate} />}
            {currentView === 'members' && <MemberList onNavigate={handleNavigate} />}
            {currentView === 'add_member' && <MemberForm onNavigate={handleNavigate} />}
            {currentView === 'edit_member' && (
              <MemberForm memberIdToEdit={selectedMemberId} onNavigate={handleNavigate} />
            )}
            {currentView === 'profile' && selectedMemberId && (
              <MemberProfile memberId={selectedMemberId} onNavigate={handleNavigate} />
            )}
            {currentView === 'birthdays' && <BirthdaysView onNavigate={handleNavigate} />}
            {currentView === 'departments' && <DepartmentsView onNavigate={handleNavigate} />}
            {currentView === 'reports' && <ReportsView onNavigate={handleNavigate} />}
            {currentView === 'administrators' && <AdministratorsView />}
            {currentView === 'settings' && <SettingsView />}
            {currentView === 'audit_logs' && <AuditLogsView />}
          </div>
        </main>
      </div>

      {/* Global Toast Notification Container */}
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <ChurchProvider>
        <MainLayout />
      </ChurchProvider>
    </AuthProvider>
  );
}
