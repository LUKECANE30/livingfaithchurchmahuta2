import React, { useState, useEffect } from 'react';
import {
  Calendar,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Bell,
  ExternalLink,
  ShieldCheck,
  Clock,
  Sparkles,
  CalendarCheck,
  ChevronRight,
  Info,
  Download,
  FileText,
  UserCheck,
  Mail,
  Phone,
  Link,
  Users
} from 'lucide-react';
import { BirthdayMember } from '../../context/ChurchContext';
import {
  getCachedCalendarToken,
  requestCalendarAccess,
  clearCalendarToken,
  fetchGoogleUserProfile,
  syncMonthBirthdaysToCalendar,
  createBirthdayCalendarEvent,
  generateGoogleCalendarWebUrl,
  SyncResult
} from '../../services/calendarService';
import { getAllAdmins, isTestAdmin } from '../../services/adminService';
import { AdminUser } from '../../types';
import { downloadBirthdaysICS } from '../../lib/icalExport';
import { useRateLimit } from '../../hooks/useRateLimit';
import { sanitizeErrorMessage } from '../../lib/errorSanitizer';

interface GoogleCalendarSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  celebrantsThisMonth: BirthdayMember[];
  allCelebrants: BirthdayMember[];
  currentMonthName: string;
  churchName: string;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', message: string) => void;
}

export const GoogleCalendarSyncModal: React.FC<GoogleCalendarSyncModalProps> = ({
  isOpen,
  onClose,
  celebrantsThisMonth,
  allCelebrants,
  currentMonthName,
  churchName,
  onToast
}) => {
  const [token, setToken] = useState<string | null>(getCachedCalendarToken());
  const [userProfile, setUserProfile] = useState<{ email?: string; name?: string } | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncProgress, setSyncProgress] = useState<{ current: number; total: number; memberName: string } | null>(null);
  const [syncScope, setSyncScope] = useState<'allYear' | 'thisMonth'>('allYear');
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [syncSingleMemberId, setSyncSingleMemberId] = useState<string | null>(null);

  // Super Admins list
  const [superAdmins, setSuperAdmins] = useState<AdminUser[]>([]);
  const [includeSuperAdmins, setIncludeSuperAdmins] = useState<boolean>(true);

  // Rate Limiting
  const { allowed: syncAllowed, remainingSeconds: syncRemainingSeconds } = useRateLimit('CALENDAR_SYNC_BATCH');

  // Load super admins and check auth on load
  useEffect(() => {
    if (isOpen) {
      const cached = getCachedCalendarToken();
      if (cached) {
        setToken(cached);
        fetchGoogleUserProfile(cached).then((profile) => {
          if (profile) setUserProfile(profile);
        });
      }

      // Fetch super admins
      getAllAdmins().then((admins) => {
        const supers = admins.filter(
          (a) => a.role === 'super_admin' && a.status === 'active' && !isTestAdmin(a)
        );
        // Ensure only real super admins are present
        setSuperAdmins(supers);
      });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const targetList = syncScope === 'thisMonth' ? celebrantsThisMonth : allCelebrants;
  const currentMonthIndex = new Date().getMonth();

  // Super admin emails to invite
  const superAdminEmailList = includeSuperAdmins
    ? superAdmins.map((s) => s.email).filter((e): e is string => !!e && e.includes('@'))
    : [];

  const handleConnectGoogle = async () => {
    setIsAuthenticating(true);
    setAuthError(null);
    try {
      const accessToken = await requestCalendarAccess();
      setToken(accessToken);
      const profile = await fetchGoogleUserProfile(accessToken);
      if (profile) setUserProfile(profile);
      onToast('success', `Connected to Google Calendar${profile?.email ? ` (${profile.email})` : ''}!`);
    } catch (err) {
      const msg = sanitizeErrorMessage(err, 'Google OAuth sign-in popup was closed or blocked.');
      setAuthError(msg);
      onToast('error', msg);
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleDisconnect = () => {
    clearCalendarToken();
    setToken(null);
    setUserProfile(null);
    setSyncResult(null);
    setAuthError(null);
    setSyncProgress(null);
    onToast('info', 'Disconnected from Google Calendar.');
  };

  const handleDownloadICS = () => {
    if (targetList.length === 0) {
      onToast('warning', 'No celebrants in the selected scope to export.');
      return;
    }
    const filename = `${churchName.replace(/[^a-zA-Z0-9]/g, '_')}_${syncScope === 'thisMonth' ? currentMonthName : 'all_year'}_birthdays.ics`;
    downloadBirthdaysICS(targetList, churchName, filename);
    onToast('success', `Downloaded ${targetList.length} celebrants as iCal (.ics) calendar file!`);
  };

  const handleSyncAll = async () => {
    let activeToken = token || getCachedCalendarToken();
    if (!activeToken) {
      try {
        activeToken = await requestCalendarAccess();
        setToken(activeToken);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google Calendar authorization popup was closed or blocked.';
        setAuthError(msg);
        onToast('error', 'Google Calendar authorization is required to sync directly, or you can download the .ics calendar file below.');
        return;
      }
    }

    if (targetList.length === 0) {
      onToast('warning', `No celebrants found in the selected scope (${syncScope === 'thisMonth' ? currentMonthName : 'all year'}).`);
      return;
    }

    setIsSyncing(true);
    setSyncResult(null);
    setSyncProgress({ current: 0, total: targetList.length, memberName: 'Starting synchronization...' });

    try {
      const result = await syncMonthBirthdaysToCalendar(
        activeToken,
        targetList,
        churchName,
        new Date().getFullYear(),
        syncScope === 'thisMonth' ? currentMonthIndex : undefined,
        superAdminEmailList,
        (current, total, memberName) => {
          setSyncProgress({ current, total, memberName });
        }
      );

      setSyncResult(result);

      if (result.successCount > 0) {
        onToast(
          'success',
          `Linked ${result.successCount} member birthday${result.successCount > 1 ? 's' : ''} with names & phone numbers to Google Calendar!`
        );
      } else if (result.existingCount > 0 && result.failedCount === 0) {
        onToast('info', `All ${result.existingCount} member birthdays are already scheduled in your Google Calendar.`);
      } else if (result.failedCount > 0) {
        onToast('warning', `Synced with ${result.failedCount} errors. Check the details below.`);
      }
    } catch (err) {
      console.error('Calendar Sync Error:', err);
      const safeMsg = sanitizeErrorMessage(err, 'Error synchronizing with Google Calendar');
      onToast('error', safeMsg);
    } finally {
      setIsSyncing(false);
      setSyncProgress(null);
    }
  };

  const handleSyncSingle = async (member: BirthdayMember) => {
    let activeToken = token || getCachedCalendarToken();
    if (!activeToken) {
      try {
        activeToken = await requestCalendarAccess();
        setToken(activeToken);
      } catch {
        // Fallback to direct web URL
        const webUrl = generateGoogleCalendarWebUrl(member, churchName, new Date().getFullYear(), superAdminEmailList);
        window.open(webUrl, '_blank');
        onToast('info', `Opened Google Calendar event creation page for ${member.fullName}`);
        return;
      }
    }

    setSyncSingleMemberId(member.id);
    try {
      const res = await createBirthdayCalendarEvent(
        activeToken,
        member,
        churchName,
        new Date().getFullYear(),
        superAdminEmailList
      );
      onToast('success', `Created calendar reminder for ${member.fullName} (${member.phoneNumber || 'No phone'})!`);
      if (res.htmlLink) {
        window.open(res.htmlLink, '_blank');
      }
    } catch (err) {
      const safeErr = sanitizeErrorMessage(err, `Failed to add reminder for ${member.fullName}`);
      onToast('error', safeErr);
    } finally {
      setSyncSingleMemberId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-neutral-950 via-slate-900 to-red-950 text-white p-6 relative flex items-start justify-between">
          <div className="space-y-1.5 pr-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-600/30 border border-red-500/30 text-red-200 text-xs font-black uppercase tracking-wider">
              <Calendar className="w-3.5 h-3.5 text-red-400" />
              <span>Super Admin Google Calendar Sync</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              Link Member Birthdays to Google Calendar
            </h3>
            <p className="text-xs sm:text-sm text-neutral-300">
              Synchronize all church member birthday dates, full names, and phone numbers directly to Super Admin Google Calendars with recurring annual reminders.
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1 text-slate-800">
          {/* Connection Status Card */}
          <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black ${
                  token
                    ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                    : 'bg-red-100 text-red-700 border border-red-200'
                }`}
              >
                {token ? <CheckCircle2 className="w-6 h-6" /> : <Calendar className="w-6 h-6" />}
              </div>

              <div>
                <p className="text-xs uppercase tracking-wider text-slate-500 font-extrabold">
                  Admin Calendar Account
                </p>
                <h4 className="text-sm font-bold text-slate-900">
                  {token
                    ? userProfile?.email
                      ? `Connected as ${userProfile.email}`
                      : 'Google Calendar Connected'
                    : 'Ready to connect Google Calendar'}
                </h4>
                <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Secure Google Workspace OAuth verified</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {token ? (
                <button
                  onClick={handleDisconnect}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 transition-colors"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  id="google-calendar-connect-btn"
                  onClick={handleConnectGoogle}
                  disabled={isAuthenticating}
                  className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white bg-red-600 hover:bg-red-700 flex items-center gap-2 shadow-xs transition-colors disabled:opacity-50"
                >
                  {isAuthenticating ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{isAuthenticating ? 'Authorizing...' : 'Authorize Google Account'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Super Admins Linking Box */}
          <div className="p-4 rounded-2xl border border-red-200 bg-red-50/60 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-red-600" />
                <h4 className="text-xs font-black uppercase tracking-wider text-red-950">
                  Super Admin Receivers ({superAdmins.length})
                </h4>
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSuperAdmins}
                  onChange={(e) => setIncludeSuperAdmins(e.target.checked)}
                  className="w-4 h-4 rounded text-red-600 focus:ring-red-500 border-slate-300"
                />
                <span className="text-xs font-bold text-slate-800">
                  Include all Super Admins as attendees
                </span>
              </label>
            </div>

            <p className="text-xs text-slate-600">
              When syncing, all member events include each Super Admin Gmail address so the birthdays appear on all super admin devices and calendars:
            </p>

            <div className="flex flex-wrap gap-2 pt-1">
              {superAdmins.map((admin) => (
                <div
                  key={admin.uid}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-red-200 text-xs text-slate-800 font-medium shadow-2xs"
                >
                  <UserCheck className="w-3.5 h-3.5 text-red-600" />
                  <span className="font-bold">{admin.displayName || 'Super Admin'}:</span>
                  <span className="text-slate-600 font-mono text-[11px]">{admin.email}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Fallback & Auth Notice Banner */}
          {authError && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-2.5 animate-fade-in">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-bold text-amber-900">Google OAuth Notice</p>
                  <p className="text-amber-800 leading-relaxed">
                    {authError} You can also download the complete .ics file to import into all Super Admin Google Calendars at once.
                  </p>
                </div>
              </div>

              <div className="pt-1 flex flex-wrap gap-2">
                <button
                  onClick={handleDownloadICS}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .ICS Calendar File</span>
                </button>
                <button
                  onClick={handleConnectGoogle}
                  className="px-3.5 py-2 rounded-xl bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-bold text-xs transition-colors"
                >
                  Retry Authorization
                </button>
              </div>
            </div>
          )}

          {/* Scope Selector: All Year vs This Month */}
          <div className="space-y-3">
            <label className="text-xs font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-red-600" />
              Select Synchronization Scope
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                onClick={() => setSyncScope('allYear')}
                className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                  syncScope === 'allYear'
                    ? 'border-red-600 bg-red-50/50 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-red-700 bg-red-100 px-2 py-0.5 rounded-md">
                    Full Church Roster
                  </span>
                  <span className="text-lg font-black text-slate-900">{allCelebrants.length}</span>
                </div>
                <h5 className="font-bold text-slate-900 text-sm mt-2">
                  All 12 Months (All Birthdays)
                </h5>
                <p className="text-xs text-slate-500 mt-0.5">
                  Link all {allCelebrants.length} church member birthdays across the entire year to Super Admin calendars.
                </p>
              </div>

              <div
                onClick={() => setSyncScope('thisMonth')}
                className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                  syncScope === 'thisMonth'
                    ? 'border-red-600 bg-red-50/50 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                    Current Month
                  </span>
                  <span className="text-lg font-black text-slate-900">{celebrantsThisMonth.length}</span>
                </div>
                <h5 className="font-bold text-slate-900 text-sm mt-2">
                  This Month ({currentMonthName})
                </h5>
                <p className="text-xs text-slate-500 mt-0.5">
                  Schedule reminders only for the {celebrantsThisMonth.length} members celebrating in {currentMonthName}.
                </p>
              </div>
            </div>
          </div>

          {/* Event Content & Format Details Box */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-xs">
              <Bell className="w-4 h-4 text-red-600" />
              <span>Event Details Formatted on Each Calendar Entry</span>
            </div>
            <ul className="text-xs text-slate-700 space-y-1.5 pl-6 list-disc">
              <li>
                <strong>Event Title:</strong> <code className="bg-white px-1.5 py-0.5 rounded text-red-700 border border-slate-200 font-mono text-[11px]">🎂 Birthday: [Full Name] ([Phone Number]) - Living Faith Church</code>
              </li>
              <li>
                <strong>Event Body:</strong> Celebrant Full Name, Member ID, Phone Number (with tap-to-call link), 1-click WhatsApp blessing link, Department, and Pastoral Action note.
              </li>
              <li>
                <strong>Notifications:</strong> Pop-up 1 day prior (9:00 AM) + morning of birthday (7:00 AM) notification.
              </li>
              <li>
                <strong>Annual Recurrence:</strong> Automatically repeats every year on Google Calendar.
              </li>
            </ul>
          </div>

          {/* Sync Progress Bar */}
          {isSyncing && syncProgress && (
            <div className="p-4 rounded-2xl border border-red-200 bg-red-50/80 space-y-2 animate-fade-in">
              <div className="flex items-center justify-between text-xs font-bold text-red-950">
                <span className="flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-red-600 animate-spin" />
                  <span>Syncing {syncProgress.current} of {syncProgress.total}...</span>
                </span>
                <span>{Math.round((syncProgress.current / Math.max(1, syncProgress.total)) * 100)}%</span>
              </div>
              <div className="w-full bg-red-200 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-red-600 h-2.5 rounded-full transition-all duration-300"
                  style={{ width: `${Math.round((syncProgress.current / Math.max(1, syncProgress.total)) * 100)}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-600 truncate">
                Current member: <span className="font-bold text-slate-900">{syncProgress.memberName}</span>
              </p>
            </div>
          )}

          {/* Sync Result Summary */}
          {syncResult && (
            <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-950 space-y-2">
              <div className="flex items-center gap-2 font-bold text-sm text-emerald-900">
                <CalendarCheck className="w-5 h-5 text-emerald-600" />
                <span>Synchronization Finished</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center pt-1">
                <div className="bg-white/80 rounded-xl p-2 border border-emerald-200">
                  <p className="text-[10px] uppercase font-bold text-slate-500">Newly Linked</p>
                  <p className="text-lg font-black text-emerald-700">{syncResult.successCount}</p>
                </div>
                <div className="bg-white/80 rounded-xl p-2 border border-emerald-200">
                  <p className="text-[10px] uppercase font-bold text-slate-500">Already In Calendar</p>
                  <p className="text-lg font-black text-slate-700">{syncResult.existingCount}</p>
                </div>
                <div className="bg-white/80 rounded-xl p-2 border border-emerald-200">
                  <p className="text-[10px] uppercase font-bold text-slate-500">Errors</p>
                  <p className="text-lg font-black text-red-600">{syncResult.failedCount}</p>
                </div>
              </div>

              {syncResult.errors.length > 0 && (
                <div className="mt-2 text-xs text-red-700 bg-red-100/70 p-2.5 rounded-xl space-y-1">
                  <p className="font-bold">Errors encountered:</p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {syncResult.errors.slice(0, 3).map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Preview of Members with Name & Phone Numbers */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600">
              <span>Member Celebrants in Scope ({targetList.length})</span>
              <span className="text-[11px] text-slate-400">All names & phone numbers included</span>
            </div>

            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-2xl divide-y divide-slate-100 bg-white">
              {targetList.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  No celebrants found in this timeframe.
                </div>
              ) : (
                targetList.map((m) => {
                  const webUrl = generateGoogleCalendarWebUrl(m, churchName, new Date().getFullYear(), superAdminEmailList);
                  return (
                    <div key={m.id} className="p-3 flex items-center justify-between gap-2 hover:bg-slate-50">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 truncate">{m.fullName}</p>
                        <p className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                          <span className="text-red-700 font-semibold">{m.formattedBirthday}</span>
                          <span>•</span>
                          <span className="flex items-center gap-1 font-mono font-bold text-slate-700">
                            <Phone className="w-3 h-3 text-slate-400" />
                            {m.phoneNumber || 'No phone'}
                          </span>
                          <span>•</span>
                          <span>{m.department || 'General Assembly'}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={webUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="Open pre-filled Google Calendar event web page"
                          className="px-2 py-1 rounded-lg text-[11px] font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span className="hidden sm:inline">Preview</span>
                        </a>

                        <button
                          onClick={() => handleSyncSingle(m)}
                          disabled={syncSingleMemberId === m.id || isSyncing}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center gap-1"
                        >
                          {syncSingleMemberId === m.id ? (
                            <RefreshCw className="w-3 h-3 animate-spin text-white" />
                          ) : (
                            <Calendar className="w-3 h-3 text-white" />
                          )}
                          <span>Sync</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 sm:p-6 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 self-start sm:self-center">
            <button
              onClick={handleDownloadICS}
              className="text-xs font-bold text-slate-600 hover:text-red-600 flex items-center gap-1.5 transition-colors"
              title="Download standard .ics file for offline/manual import into any calendar"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .ICS</span>
            </button>
            <span className="text-slate-300">•</span>
            <a
              href="https://calendar.google.com"
              target="_blank"
              rel="noreferrer"
              className="text-xs font-bold text-slate-600 hover:text-red-600 flex items-center gap-1.5 transition-colors"
            >
              <span>Open Google Calendar</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-white text-xs sm:text-sm font-bold transition-colors"
            >
              Close
            </button>

            <button
              id="google-calendar-sync-all-action-btn"
              onClick={handleSyncAll}
              disabled={isSyncing || targetList.length === 0}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-md shadow-red-600/25 transition-all active:scale-95 disabled:opacity-50"
            >
              {isSyncing ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CalendarCheck className="w-4 h-4" />
              )}
              <span>
                {isSyncing
                  ? 'Linking All Birthdays...'
                  : `Link All ${targetList.length} Birthdays to Super Admin Calendars`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
