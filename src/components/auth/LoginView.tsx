import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useChurch } from '../../context/ChurchContext';
import { LivingFaithLogo } from '../common/LivingFaithLogo';
import { useAuthLockout } from '../../hooks/useRateLimit';
import {
  Lock,
  Mail,
  User,
  Eye,
  EyeOff,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  ArrowRight,
  Wifi,
  WifiOff,
  AlertTriangle,
  Clock,
  KeyRound,
  Copy,
  Check,
  ExternalLink,
  HelpCircle,
  Info
} from 'lucide-react';

export const LoginView: React.FC = () => {
  const { 
    loginWithEmail, 
    loginWithGoogle, 
    signupWithEmail, 
    resetPassword,
    loginDemo, 
    isOnline 
  } = useAuth();
  const { settings, showToast } = useChurch();

  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [googleLoading, setGoogleLoading] = useState<boolean>(false);
  const [showDomainHelp, setShowDomainHelp] = useState<boolean>(false);
  const [copiedDomain, setCopiedDomain] = useState<string | null>(null);
  const [domainErrorMsg, setDomainErrorMsg] = useState<string | null>(null);

  const currentHostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const firebaseProjectId = 'gen-lang-client-0826923345';

  const copyToClipboard = (text: string) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
      setCopiedDomain(text);
      showToast('info', `Copied "${text}" to clipboard.`);
      setTimeout(() => setCopiedDomain(null), 3000);
    }
  };

  // Rate Limiting & Brute Force Lockout for email login
  const lockoutIdentifier = email.trim() ? email.trim() : 'admin_login';
  const {
    isLocked,
    countdown,
    failedAttempts,
    maxAttempts,
    attemptsLeft,
    onFailedAttempt,
    onSuccess
  } = useAuthLockout(lockoutIdentifier);

  const handleGoogleAuth = async () => {
    setGoogleLoading(true);
    setDomainErrorMsg(null);
    try {
      await loginWithGoogle();
      onSuccess();
      showToast('success', 'Successfully signed in with Google!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google authentication failed.';
      showToast('error', msg);
      if (
        msg.toLowerCase().includes('authorized domain') ||
        msg.toLowerCase().includes('unauthorized-domain') ||
        msg.toLowerCase().includes('unauthorized')
      ) {
        setDomainErrorMsg(msg);
        setShowDomainHelp(true);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();

    if (mode === 'forgot') {
      if (!email.trim()) {
        showToast('error', 'Please enter your administrator email address.');
        return;
      }
      setLoading(true);
      try {
        await resetPassword(email.trim());
        showToast('success', `Password reset instructions have been sent to ${email.trim()}.`);
        setMode('signin');
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Could not send reset email.';
        showToast('error', msg);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (isLocked && mode === 'signin') {
      showToast('error', `Sign-in is temporarily locked due to repeated failed attempts. Please wait ${countdown} seconds.`);
      return;
    }

    if (!email.trim() || !password.trim()) {
      showToast('error', 'Please fill in all required credentials.');
      return;
    }

    if (mode === 'signup') {
      if (!name.trim()) {
        showToast('error', 'Please provide your full name or title.');
        return;
      }
      if (password.length < 6) {
        showToast('error', 'Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        showToast('error', 'Passwords do not match.');
        return;
      }

      setLoading(true);
      try {
        await signupWithEmail(email.trim(), password, name.trim());
        onSuccess();
        showToast('success', `Welcome, ${name.trim()}! Your administrator account is ready.`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Registration failed.';
        showToast('error', msg);
      } finally {
        setLoading(false);
      }
      return;
    }

    // Sign in mode
    setLoading(true);
    try {
      await loginWithEmail(email.trim(), password);
      onSuccess();
      showToast('success', 'Signed in successfully.');
    } catch (err: unknown) {
      const nextState = onFailedAttempt();
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (nextState.isLocked) {
        showToast('error', `Too many failed attempts. Login locked for ${nextState.remainingSeconds} seconds.`);
      } else {
        showToast('error', `${msg} (${nextState.attemptsLeft} attempt${nextState.attemptsLeft === 1 ? '' : 's'} remaining).`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = (role: 'super_admin' | 'admin') => {
    onSuccess();
    loginDemo(role);
    showToast(
      'success',
      `Signed in as ${role === 'super_admin' ? 'Super Administrator' : 'Standard Admin'} (Demo Mode)`
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden">
      {/* Ambient background glow */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-red-600/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-red-800/5 rounded-full blur-3xl pointer-events-none" />

      {/* Main Box */}
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl shadow-xl overflow-hidden z-10 animate-fade-in">
        {/* Top Header Banner */}
        <div className="p-7 text-center bg-slate-50 border-b border-slate-200 relative">
          <div className="w-16 h-16 flex items-center justify-center mx-auto mb-2.5 bg-transparent">
            <LivingFaithLogo className="w-14 h-14 drop-shadow-sm" variant="dark" />
          </div>

          <h1 className="text-lg sm:text-xl font-black text-slate-950 tracking-tight leading-snug">
            {settings.churchName || 'LIVING FAITH CHURCH MAHUTA, KADUNA'}
          </h1>
          <p className="text-xs text-red-600 font-extrabold uppercase tracking-wider mt-1">
            Membership Management Portal
          </p>

          <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200 text-[11px] text-slate-600 font-medium shadow-xs">
            {isOnline ? (
              <>
                <Wifi className="w-3 h-3 text-emerald-600" />
                <span>Connected to Firebase</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3 text-red-600" />
                <span>Offline Storage Active</span>
              </>
            )}
          </div>
        </div>

        {/* Tab Toggle between Sign In & Sign Up */}
        <div className="flex border-b border-slate-200 bg-slate-100/80 p-1">
          <button
            type="button"
            id="auth-tab-signin"
            onClick={() => setMode('signin')}
            className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
              mode === 'signin'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            id="auth-tab-signup"
            onClick={() => setMode('signup')}
            className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
              mode === 'signup'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            Sign Up
          </button>
        </div>

        {/* Form Body */}
        <div className="p-6 sm:p-7 space-y-5">
          {/* Rate limit lockout warning banner */}
          {isLocked && mode === 'signin' ? (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs space-y-2 animate-fade-in">
              <div className="flex items-center gap-2 font-bold text-red-700">
                <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                <span>Security Lockout Active</span>
              </div>
              <p className="text-[11px] text-red-800 leading-relaxed">
                Too many consecutive failed login attempts. To protect this portal, email sign-in is paused. You can still sign in with Google or wait.
              </p>
              <div className="flex items-center justify-between pt-1 border-t border-red-200 font-mono text-[11px]">
                <span className="flex items-center gap-1 text-red-700">
                  <Clock className="w-3.5 h-3.5" /> Retry available in:
                </span>
                <span className="font-black text-red-700 text-xs">{countdown}s</span>
              </div>
            </div>
          ) : failedAttempts > 0 && attemptsLeft < maxAttempts && mode === 'signin' ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center justify-between animate-fade-in">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Failed login attempts: {failedAttempts}/{maxAttempts}</span>
              </div>
              <span className="font-bold text-amber-700">{attemptsLeft} left</span>
            </div>
          ) : null}

          {/* Google Sign-in / Sign-up Button */}
          <div>
            <button
              type="button"
              id="google-auth-btn"
              onClick={handleGoogleAuth}
              disabled={googleLoading || loading}
              className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 text-slate-900 font-bold text-sm shadow-xs transition-all flex items-center justify-center gap-3 active:scale-95 disabled:opacity-50 border border-slate-300"
            >
              {googleLoading ? (
                <span className="w-5 h-5 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>
                    {mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}
                  </span>
                </>
              )}
            </button>

            <div className="flex items-center justify-between mt-2 px-1">
              <button
                type="button"
                onClick={() => setShowDomainHelp(!showDomainHelp)}
                className="text-[11px] text-slate-500 hover:text-red-700 flex items-center gap-1 font-semibold transition-colors"
              >
                <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                <span>{showDomainHelp ? 'Hide Authorized Domain info' : 'Need help with Firebase Authorized Domain?'}</span>
              </button>
            </div>

            {/* Firebase Authorized Domain Helper Card */}
            {showDomainHelp && (
              <div className="mt-3 p-4 rounded-2xl bg-slate-900 text-white border border-slate-800 text-xs space-y-3 animate-fade-in shadow-xl">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="font-black text-amber-300 uppercase tracking-wider text-[11px]">
                      Firebase Authorized Domain Configuration
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDomainHelp(false)}
                    className="text-slate-400 hover:text-white text-xs font-bold"
                  >
                    ✕
                  </button>
                </div>

                {domainErrorMsg && (
                  <p className="text-red-300 text-[11px] bg-red-950/60 p-2 rounded-lg border border-red-800/60">
                    {domainErrorMsg}
                  </p>
                )}

                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Google Sign-In requires your app domain to be added under <strong>Authentication &gt; Settings &gt; Authorized domains</strong> in Firebase Console.
                </p>

                <div className="space-y-2">
                  <div className="bg-slate-950/80 p-2.5 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] uppercase font-bold text-slate-400">Current App Domain</span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(currentHostname)}
                        className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1"
                      >
                        {copiedDomain === currentHostname ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedDomain === currentHostname ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <code className="text-[11px] font-mono text-emerald-300 block break-all select-all">
                      {currentHostname || 'ais-dev-liarmyulkwt6iueswvolxu-1209063062.europe-west2.run.app'}
                    </code>
                  </div>

                  <div className="bg-slate-950/80 p-2.5 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] uppercase font-bold text-slate-400">Shared / Preview App Domain</span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard('ais-pre-liarmyulkwt6iueswvolxu-1209063062.europe-west2.run.app')}
                        className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1"
                      >
                        {copiedDomain === 'ais-pre-liarmyulkwt6iueswvolxu-1209063062.europe-west2.run.app' ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedDomain === 'ais-pre-liarmyulkwt6iueswvolxu-1209063062.europe-west2.run.app' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <code className="text-[11px] font-mono text-emerald-300 block break-all select-all">
                      ais-pre-liarmyulkwt6iueswvolxu-1209063062.europe-west2.run.app
                    </code>
                  </div>
                </div>

                <div className="pt-1 space-y-2 border-t border-slate-800 text-[11px]">
                  <p className="text-slate-300">
                    <strong>Missing Permission?</strong> In Google Cloud IAM, your Google account needs the <strong>Firebase Authentication Admin</strong> or <strong>Editor/Owner</strong> role on project <code className="text-amber-300 font-mono">{firebaseProjectId}</code>.
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] flex items-center gap-1.5 transition-colors shadow-xs"
                    >
                      <span>Open Firebase Authorized Domains</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>

                    <a
                      href={`https://console.cloud.google.com/iam-admin/iam?project=${firebaseProjectId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center gap-1.5 transition-colors"
                    >
                      <span>Google Cloud IAM Roles</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            )}

            <div className="relative flex items-center justify-center my-4">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0">
                Or with Email
              </span>
              <div className="border-t border-slate-200 w-full" />
            </div>
          </div>

          {/* Email / Password Form */}
          <form onSubmit={handleEmailAuth} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Full Name / Title
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    id="signup-name-input"
                    value={name}
                    disabled={loading}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Pastor / Deacon / Leader Name"
                    className="w-full bg-slate-50 text-sm text-slate-900 placeholder-slate-400 pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-red-600 focus:bg-white font-medium disabled:opacity-50"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Administrator Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="email"
                  id="auth-email-input"
                  value={email}
                  disabled={(isLocked && mode === 'signin') || loading}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pastor@church.org"
                  className="w-full bg-slate-50 text-sm text-slate-900 placeholder-slate-400 pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-red-600 focus:bg-white font-medium disabled:opacity-50"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => setMode('forgot')}
                      className="text-[11px] text-red-600 hover:text-red-700 font-bold"
                    >
                      Forgot?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="auth-password-input"
                    value={password}
                    disabled={(isLocked && mode === 'signin') || loading}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-slate-50 text-sm text-slate-900 placeholder-slate-400 pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-red-600 focus:bg-white font-medium disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="signup-confirm-password-input"
                    value={confirmPassword}
                    disabled={loading}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-slate-50 text-sm text-slate-900 placeholder-slate-400 pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-red-600 focus:bg-white font-medium disabled:opacity-50"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              id="auth-submit-btn"
              disabled={loading || (isLocked && mode === 'signin')}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold text-sm shadow-md hover:shadow-lg shadow-red-600/25 transition-all flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 mt-1"
            >
              {loading ? (
                <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : isLocked && mode === 'signin' ? (
                <>
                  <Clock className="w-4 h-4" />
                  <span>Locked ({countdown}s)</span>
                </>
              ) : mode === 'signup' ? (
                <>
                  <span>Create Administrator Account</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : mode === 'forgot' ? (
                <>
                  <span>Send Reset Email</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <span>Sign In Administrator</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => setMode('signin')}
                className="w-full text-center text-xs text-slate-600 hover:text-slate-900 pt-1 font-semibold"
              >
                Back to Sign In
              </button>
            )}
          </form>

          {/* Quick Demo Access Bar */}
          <div className="pt-3.5 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="flex items-center gap-1 font-extrabold text-red-600">
                <Sparkles className="w-3.5 h-3.5" />
                Quick Demo Access:
              </span>
              <span className="text-[10px] text-slate-400 font-semibold">1-Click Sign In</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                id="demo-super-admin-btn"
                onClick={() => handleQuickDemo('super_admin')}
                className="p-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-xs font-bold text-red-700 border border-red-200 flex flex-col items-center text-center transition-all hover:scale-[1.02]"
              >
                <span>Super Admin</span>
                <span className="text-[10px] font-medium text-red-600/80">Full control & Delete</span>
              </button>

              <button
                type="button"
                id="demo-admin-btn"
                onClick={() => handleQuickDemo('admin')}
                className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 border border-slate-200 flex flex-col items-center text-center transition-all hover:scale-[1.02]"
              >
                <span>Standard Admin</span>
                <span className="text-[10px] font-medium text-slate-500">View & Edit records</span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 text-center text-[11px] text-slate-500 font-medium">
          Secure Firebase Authentication & Firestore Database
        </div>
      </div>
    </div>
  );
};
