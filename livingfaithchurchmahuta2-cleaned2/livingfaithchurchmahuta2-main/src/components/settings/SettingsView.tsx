import { RestoreMembers } from './RestoreMembers';
import React, { useState } from 'react';
import { useChurch } from '../../context/ChurchContext';
import { useAuth } from '../../context/AuthContext';
import { clearAllRateLimits } from '../../lib/rateLimiter';
import { sanitizeErrorMessage } from '../../lib/errorSanitizer';
import {
  Settings,
  Building,
  Phone,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  Lock,
  Activity,
  RotateCcw,
  Zap
} from 'lucide-react';

export const SettingsView: React.FC = () => {
  const { settings, saveChurchSettings, showToast } = useChurch();
  const { isSuperAdmin } = useAuth();

  const [churchName, setChurchName] = useState<string>(settings.churchName);
  const [memberIdPrefix, setMemberIdPrefix] = useState<string>(settings.memberIdPrefix);
  const [nextSequenceNumber, setNextSequenceNumber] = useState<number>(settings.nextSequenceNumber);
  const [phoneNumber, setPhoneNumber] = useState<string>(settings.phoneNumber);
  const [email, setEmail] = useState<string>(settings.email);
  const [address, setAddress] = useState<string>(settings.address);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [rateLimitsResetAt, setRateLimitsResetAt] = useState<string | null>(null);

  const handleResetRateLimits = () => {
    clearAllRateLimits();
    setRateLimitsResetAt(new Date().toLocaleTimeString());
    showToast('success', 'All system rate limits and authentication lockouts have been reset.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      showToast('error', 'Only Super Administrators can update church settings.');
      return;
    }
    if (!churchName.trim() || !memberIdPrefix.trim()) {
      showToast('error', 'Church Name and Member ID Prefix are required.');
      return;
    }

    setIsSaving(true);
    try {
      await saveChurchSettings({
        churchName: churchName.trim(),
        memberIdPrefix: memberIdPrefix.trim().toUpperCase(),
        nextSequenceNumber: Math.max(1, Number(nextSequenceNumber) || 1),
        phoneNumber: phoneNumber.trim(),
        email: email.trim(),
        address: address.trim(),
      });
      showToast('success', 'Church configuration saved to Firebase!');
    } catch (err: unknown) {
      const msg = sanitizeErrorMessage(err, 'Failed to save church settings.');
      showToast('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  const sampleId = `${(memberIdPrefix || 'CH').toUpperCase()}-${String(nextSequenceNumber || 1).padStart(6, '0')}`;

  return (
    <div id="church-settings-page" className="max-w-4xl mx-auto space-y-6 animate-fade-in pb-20">
      {/* Banner */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 text-slate-900 shadow-sm border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 text-red-700 text-xs font-extrabold uppercase tracking-wider mb-2 border border-red-200">
            <Settings className="w-3.5 h-3.5 text-red-600" />
            <span>Church Configuration</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-950 tracking-tight">
            System & Identification Settings
          </h2>
          <p className="text-sm text-slate-600 max-w-xl font-medium">
            Configure your ministry name, sequential ID generator prefix, and official header details for PDF roster generation.
          </p>
        </div>
      </div>

      {!isSuperAdmin && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex items-center gap-3 text-red-900 text-xs">
          <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />
          <span>
            You are viewing settings in <strong>Read-Only Mode</strong>. Super Administrator privileges are required to modify system configuration.
          </span>
        </div>
      )}

      {/* Form */}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 sm:p-8 space-y-6">
          {/* Section 1: Church Name & Member ID Prefix */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 mb-4 flex items-center gap-2">
              <Building className="w-4 h-4 text-red-600" />
              <span>1. Church Name & Sequential ID Format</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Official Church / Ministry Name
                </label>
                <input
                  type="text"
                  value={churchName}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setChurchName(e.target.value)}
                  placeholder="e.g. LIVING FAITH CHURCH MAHUTA, KADUNA"
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-bold text-slate-900"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Member ID Prefix (2 to 5 Letters)
                </label>
                <input
                  type="text"
                  value={memberIdPrefix}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setMemberIdPrefix(e.target.value.toUpperCase())}
                  maxLength={6}
                  placeholder="e.g. LFCM, WIN"
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-mono font-bold text-red-600"
                  required
                />
                <p className="text-[11px] text-slate-500 mt-1">Used at beginning of every member ID.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Next Sequence Counter
                </label>
                <input
                  type="number"
                  value={nextSequenceNumber}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setNextSequenceNumber(Number(e.target.value))}
                  min={1}
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-mono text-slate-900"
                  required
                />
                <p className="text-[11px] text-slate-500 mt-1">Auto-increments upon each new registration.</p>
              </div>

              {/* Live Preview of Next ID */}
              <div className="sm:col-span-2 bg-red-50/70 border border-red-200 rounded-xl p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Sparkles className="w-5 h-5 text-red-600" />
                  <div>
                    <p className="text-xs font-bold text-red-950">Next Generated Member ID Preview:</p>
                    <p className="font-mono text-base font-extrabold text-red-600">{sampleId}</p>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-red-700 bg-red-200/60 px-2 py-0.5 rounded">
                  Format: PREFIX-000000
                </span>
              </div>
            </div>
          </div>

          {/* Section 2: Contact & Official Header Info */}
          <div className="pt-6 border-t border-slate-200 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2">
              <Phone className="w-4 h-4 text-red-600" />
              <span>2. Secretariat Contact & Document Header Info</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Church Phone Number
                </label>
                <input
                  type="text"
                  value={phoneNumber}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+234 803 000 0000"
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Church Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="secretariat@lfcmahuta.org"
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Church Physical Address
                </label>
                <input
                  type="text"
                  value={address}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Living Faith Church (Winners' Chapel), Mahuta, Kaduna"
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Security & Rate Limiting Protection */}
          <div className="pt-6 border-t border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>3. Active Security & Rate Limiting Controls</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automated sliding-window rate limiters prevent API quota exhaustion and brute-force intrusion.
                </p>
              </div>

              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={handleResetRateLimits}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-red-50 text-slate-700 hover:text-red-700 text-xs font-bold border border-slate-200 flex items-center gap-1.5 transition-colors self-start sm:self-auto"
                  title="Clear all active rate limits and lockouts"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset All Rate Limits</span>
                </button>
              )}
            </div>

            {rateLimitsResetAt && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-950 rounded-xl text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Rate limits and authentication counters successfully reset at {rateLimitsResetAt}.</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-red-600" />
                    <span>Admin Sign-In</span>
                  </span>
                  <span className="text-[10px] font-extrabold uppercase text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                    Active
                  </span>
                </div>
                <p className="text-xs text-slate-600 font-medium">5 attempts / 15 mins</p>
                <p className="text-[11px] text-slate-400">Progressive 60s - 900s lockout on failed passwords.</p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-600" />
                    <span>Google Calendar Sync</span>
                  </span>
                  <span className="text-[10px] font-extrabold uppercase text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                    Active
                  </span>
                </div>
                <p className="text-xs text-slate-600 font-medium">4 syncs / min (120ms throttle)</p>
                <p className="text-[11px] text-slate-400">Auto retry with exponential backoff on 429 quota errors.</p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-blue-600" />
                    <span>CSV Roster Import</span>
                  </span>
                  <span className="text-[10px] font-extrabold uppercase text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                    Active
                  </span>
                </div>
                <p className="text-xs text-slate-600 font-medium">4 sync operations / min</p>
                <p className="text-[11px] text-slate-400">Protects database against rapid duplicate bulk writes.</p>
              </div>
            </div>
          </div>

          {/* Footer Save */}
          {isSuperAdmin && (
            <div className="pt-6 border-t border-slate-200 flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold text-sm shadow-md hover:shadow-lg transition-all flex items-center gap-2"
              >
                {isSaving ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Saving to Firebase...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Save Church Configuration</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </form>

      {isSuperAdmin && <RestoreMembers />}
    </div>
  );
};
