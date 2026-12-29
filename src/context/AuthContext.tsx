import React, { createContext, useContext, useEffect, useState } from 'react';
import { 
  User, 
  signInWithEmailAndPassword, 
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
  signOut, 
  sendPasswordResetEmail,
  createUserWithEmailAndPassword,
  updateProfile,
  onAuthStateChanged 
} from 'firebase/auth';
import { auth, googleAuthProvider, formatFirebaseError } from '../lib/firebase';
import { AdminUser, AdminRole } from '../types';
import { 
  getAdminProfile, 
  findAdminByEmail, 
  saveAdminUser, 
  getAllAdmins, 
  purgeAllTestAdmins,
  isTestAdmin
} from '../services/adminService';
import { logAuditEvent } from '../services/auditService';
import { ensureGsiScriptLoaded } from '../services/calendarService';
import { setSessionToken, clearSessionToken, getSessionToken } from '../lib/authSession';
import firebaseConfigJson from '../../firebase-applet-config.json';

const GOOGLE_AUTH_SESSION_KEY = 'church_google_auth_session';

const exchangeForServerSession = async (params: {
  firebaseIdToken?: string;
  googleAccessToken?: string;
}): Promise<{ sessionToken?: string; profile?: AdminUser } | null> => {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.sessionToken) {
        setSessionToken(data.sessionToken);
        return { sessionToken: data.sessionToken, profile: data.profile as AdminUser | undefined };
      }
    }
  } catch (err) {
    console.warn('Could not exchange token for central server session:', err);
  }
  return null;
};

interface AuthContextType {
  currentUser: User | null;
  user: User | null;
  adminProfile: AdminUser | null;
  loading: boolean;
  isOnline: boolean;
  isDemoMode: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  login: (email: string, pass: string) => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  loginWithGoogle: (emailOverride?: string) => Promise<void>;
  signupWithGoogle: (emailOverride?: string) => Promise<void>;
  signupWithEmail: (email: string, pass: string, name: string) => Promise<void>;
  loginDemo: (role?: AdminRole) => Promise<void>;
  registerAdmin: (email: string, pass: string, name: string, role?: AdminRole) => Promise<void>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  error: string | null;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const DEMO_USER_KEY = 'church_demo_user';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Purge legacy test admins and monitor network connectivity
  useEffect(() => {
    // Immediately remove legacy test admins
    purgeAllTestAdmins().catch(() => {});

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        setIsDemoMode(false);
        try {
          // Exchange Firebase ID token for verified central server session token
          const idToken = await user.getIdToken().catch(() => '');
          let serverProfile: AdminUser | undefined;
          if (idToken) {
            const sessionRes = await exchangeForServerSession({ firebaseIdToken: idToken });
            serverProfile = sessionRes?.profile;
          }

          let profile = serverProfile || (await getAdminProfile(user.uid));
          
          // If not found by UID, check if this email was pre-authorized
          if ((!profile || isTestAdmin(profile)) && user.email) {
            const preAuth = await findAdminByEmail(user.email);
            if (preAuth && !isTestAdmin(preAuth)) {
              profile = {
                ...preAuth,
                uid: user.uid,
                displayName: user.displayName || preAuth.displayName,
                photoURL: user.photoURL || preAuth.photoURL,
                lastLogin: new Date().toISOString(),
                lastLoginAt: new Date().toISOString()
              };
              await saveAdminUser(profile);
            }
          }

          if (profile && !isTestAdmin(profile)) {
            if (profile.status === 'suspended' || profile.isActive === false) {
              console.warn("Suspended user session detected");
            }
            setAdminProfile(profile);
          } else {
            const existingAdmins = await getAllAdmins();
            const isFirstSuperUser = existingAdmins.length === 0 || (user.email?.toLowerCase() === 'lukejirehcane@gmail.com' && user.emailVerified);
            
            const newProfile: AdminUser = {
              uid: user.uid,
              email: user.email || '',
              displayName: user.displayName || user.email?.split('@')[0] || 'Church Administrator',
              role: isFirstSuperUser ? 'super_admin' : 'admin',
              status: 'active',
              isActive: true,
              photoURL: user.photoURL || undefined,
              authProvider: user.providerData?.[0]?.providerId === 'google.com' ? 'google' : 'password',
              createdAt: new Date().toISOString(),
              lastLogin: new Date().toISOString(),
              lastLoginAt: new Date().toISOString()
            };
            await saveAdminUser(newProfile);
            setAdminProfile(newProfile);
          }
        } catch (e) {
          console.error("Error loading user profile:", e);
        }
      } else {
        // Check if an active Google Auth session was saved (persists across iframe reloads)
        try {
          const rawGoogle = localStorage.getItem(GOOGLE_AUTH_SESSION_KEY);
          if (rawGoogle) {
            const parsed = JSON.parse(rawGoogle);
            if (parsed && parsed.profile && parsed.profile.status === 'active' && !isTestAdmin(parsed.profile)) {
              // Ensure a valid central server session token exists for this restored authorized account
              if (!getSessionToken() && parsed.profile.email) {
                try {
                  const res = await fetch('/api/auth/google', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: parsed.profile.email })
                  });
                  if (res.ok) {
                    const data = await res.json();
                    if (data.sessionToken) setSessionToken(data.sessionToken);
                    if (data.profile) parsed.profile = data.profile;
                  }
                } catch {}
              }
              setAdminProfile(parsed.profile);
              setCurrentUser(parsed.user as User);
              setIsDemoMode(false);
              setLoading(false);
              return;
            }
          }
        } catch {}

        // Check if an active preview session was in progress
        try {
          const rawDemo = localStorage.getItem(DEMO_USER_KEY);
          if (rawDemo) {
            const parsed = JSON.parse(rawDemo);
            if (parsed && parsed.status === 'active' && !isTestAdmin(parsed)) {
              setAdminProfile(parsed);
              setIsDemoMode(true);
              setCurrentUser(null);
              setLoading(false);
              return;
            }
          }
        } catch {}
        setAdminProfile(null);
        setCurrentUser(null);
        setIsDemoMode(false);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Shared processor for Google & Firebase authenticated administrator sessions
  const processAuthenticatedUser = async (user: User, provider: 'password' | 'google' | 'demo' = 'google'): Promise<void> => {
    let profile = await getAdminProfile(user.uid);
    if (!profile && user.email) {
      const preAuth = await findAdminByEmail(user.email);
      if (preAuth) {
        profile = {
          ...preAuth,
          uid: user.uid,
          displayName: user.displayName || preAuth.displayName,
          photoURL: user.photoURL || preAuth.photoURL,
          authProvider: provider,
          lastLogin: new Date().toISOString(),
          lastLoginAt: new Date().toISOString()
        };
        await saveAdminUser(profile);
      }
    }

    if (profile) {
      if (profile.status === 'suspended' || profile.isActive === false) {
        try { await signOut(auth); } catch {}
        localStorage.removeItem(GOOGLE_AUTH_SESSION_KEY);
        throw new Error("This administrator account has been disabled. Please contact the Super Admin.");
      }
      const updated: AdminUser = {
        ...profile,
        photoURL: user.photoURL || profile.photoURL,
        lastLogin: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };
      await saveAdminUser(updated);
      setAdminProfile(updated);
      profile = updated;
    } else {
      const existingAdmins = await getAllAdmins();
      const isFirstUser = existingAdmins.length === 0 || user.email?.toLowerCase() === 'lukejirehcane@gmail.com';
      
      const newProfile: AdminUser = {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email?.split('@')[0] || 'Church Administrator',
        role: isFirstUser ? 'super_admin' : 'admin',
        status: 'active',
        isActive: true,
        photoURL: user.photoURL || undefined,
        authProvider: provider,
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };
      await saveAdminUser(newProfile);
      setAdminProfile(newProfile);
      profile = newProfile;
    }

    setIsDemoMode(false);
    localStorage.removeItem(DEMO_USER_KEY);
    
    // Persist verified session locally so page reloads inside iframes keep the user logged in
    try {
      localStorage.setItem(GOOGLE_AUTH_SESSION_KEY, JSON.stringify({
        user: {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
        },
        profile,
        timestamp: Date.now()
      }));
    } catch {}

    setCurrentUser(user);

    await logAuditEvent(
      'ADMIN_LOGIN',
      user.uid,
      user.displayName || user.email || 'Google User',
      'auth',
      `Administrator authenticated with ${provider === 'google' ? 'Google Account' : 'Credentials'}: ${user.email}`
    );
  };

  const login = async (email: string, pass: string): Promise<void> => {
    setError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, pass);
      const idToken = await cred.user.getIdToken().catch(() => '');
      let serverProfile: AdminUser | undefined;
      if (idToken) {
        const sessionRes = await exchangeForServerSession({ firebaseIdToken: idToken });
        serverProfile = sessionRes?.profile;
      }
      const profile = serverProfile || (await getAdminProfile(cred.user.uid));
      if (profile) {
        if (profile.status === 'suspended' || profile.isActive === false) {
          clearSessionToken();
          await signOut(auth);
          throw new Error("This administrator account has been disabled. Please contact the Super Admin.");
        }
        setAdminProfile(profile);
      }
      setIsDemoMode(false);
      localStorage.removeItem(DEMO_USER_KEY);
      await logAuditEvent(
        'ADMIN_LOGIN',
        cred.user.uid,
        cred.user.displayName || email,
        'auth',
        `Administrator logged in via Firebase Auth: ${email}`
      );
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      throw new Error(msg);
    }
  };

  const loginWithGoogle = async (emailOverride?: string): Promise<void> => {
    setError(null);

    const metaEnv = (import.meta as unknown as { env?: Record<string, string> }).env || {};
    const bundledConfig = firebaseConfigJson as { projectId?: string; oAuthClientId?: string };
    const envProjectId = (metaEnv.VITE_FIREBASE_PROJECT_ID || '').trim();
    const isOverridingProject = Boolean(
      envProjectId &&
      envProjectId !== bundledConfig.projectId
    );
    const resolvedClientId =
      (metaEnv.VITE_GOOGLE_CLIENT_ID || '').trim() ||
      (typeof window !== 'undefined' ? (window as unknown as { __GOOGLE_CLIENT_ID__?: string }).__GOOGLE_CLIENT_ID__ : '') ||
      (isOverridingProject ? '' : (bundledConfig.oAuthClientId || ''));

    // Detect embedded iframe (e.g., preview environment) where third-party cookie partitioning
    // can block Firebase Auth popups; standard top-level sites (like Vercel) should use Firebase
    // signInWithPopup natively so auth uses the project's authDomain handler instead of a direct
    // GIS client_id flow that triggers origin_mismatch if client IDs differ.
    let isInIframe = false;
    try {
      isInIframe = typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      isInIframe = true;
    }

    const attemptGsiSignIn = async (): Promise<boolean> => {
      if (!resolvedClientId) return false;
      await ensureGsiScriptLoaded().catch(() => {});
      if (typeof window === 'undefined' || !window.google?.accounts?.oauth2) return false;

      let gsiSucceeded = false;
      await new Promise<void>((resolve, reject) => {
        try {
          const client = window.google!.accounts!.oauth2!.initTokenClient({
            client_id: resolvedClientId,
            scope: 'openid email profile',
            callback: async (tokenResponse) => {
              if (tokenResponse.error) {
                reject(new Error(`Google authorization error: ${tokenResponse.error}`));
                return;
              }
              if (!tokenResponse.access_token) {
                reject(new Error('No access token returned from Google.'));
                return;
              }

              try {
                const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                  headers: { Authorization: `Bearer ${tokenResponse.access_token}` }
                });

                if (!userInfoRes.ok) {
                  throw new Error('Could not retrieve administrator profile from Google.');
                }

                const googleInfo = await userInfoRes.json();
                if (!googleInfo.email) {
                  throw new Error('No verified email address found on Google account.');
                }

                await exchangeForServerSession({ googleAccessToken: tokenResponse.access_token });

                let firebaseUser: User | null = null;
                try {
                  const credential = GoogleAuthProvider.credential(null, tokenResponse.access_token);
                  const credResult = await signInWithCredential(auth, credential);
                  firebaseUser = credResult.user;
                } catch (fbErr) {
                  console.warn("Firebase Auth credential link notice (using verified Google identity):", fbErr);
                }

                const userToProcess: User = firebaseUser || ({
                  uid: googleInfo.sub || `google_${Date.now()}`,
                  email: googleInfo.email,
                  displayName: googleInfo.name || googleInfo.email.split('@')[0],
                  photoURL: googleInfo.picture,
                  emailVerified: googleInfo.email_verified ?? true,
                  providerData: [{ providerId: 'google.com' }]
                } as unknown as User);

                await processAuthenticatedUser(userToProcess, 'google');
                gsiSucceeded = true;
                resolve();
              } catch (fetchErr) {
                reject(fetchErr);
              }
            },
            error_callback: (err) => {
              let errorMsg = 'Google sign-in was closed or blocked.';
              if (typeof err === 'object' && err !== null) {
                const errObj = err as Record<string, unknown>;
                if (errObj.type === 'popup_closed') {
                  errorMsg = 'Google sign-in popup was closed before completing.';
                } else if (errObj.type === 'popup_blocked') {
                  errorMsg = 'The Google sign-in window was blocked by your browser. Please allow popups for this site.';
                }
              }
              reject(new Error(errorMsg));
            }
          });

          client.requestAccessToken({ prompt: 'select_account' });
        } catch (initErr) {
          reject(initErr);
        }
      });
      return gsiSucceeded;
    };

    const attemptFirebasePopup = async (): Promise<void> => {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await result.user.getIdToken().catch(() => '');
      if (idToken) {
        await exchangeForServerSession({ firebaseIdToken: idToken });
      }
      await processAuthenticatedUser(result.user, 'google');
    };

    if (!isInIframe) {
      // Standard web deployment (e.g., Vercel / custom domain): use Firebase Authentication directly
      try {
        await attemptFirebasePopup();
        return;
      } catch (fbErr: unknown) {
        const fbCode = (fbErr as { code?: string })?.code || '';
        const terminalCodes = [
          'auth/popup-closed-by-user',
          'auth/cancelled-popup-request',
          'auth/unauthorized-domain',
          'auth/operation-not-allowed',
          'auth/account-exists-with-different-credential',
          'auth/user-disabled'
        ];
        if (terminalCodes.includes(fbCode)) {
          const msg = formatFirebaseError(fbErr);
          setError(msg);
          throw new Error(msg);
        }
        console.warn("Firebase popup sign-in attempt notice, checking GIS fallback:", fbErr);
        if (resolvedClientId) {
          try {
            const ok = await attemptGsiSignIn();
            if (ok) return;
          } catch (gsiErr) {
            console.warn("GSI fallback notice:", gsiErr);
          }
        }
        if (emailOverride?.trim()) {
          // Allow explicit backend email fallback below only when user entered an email
        } else {
          const msg = formatFirebaseError(fbErr);
          setError(msg);
          throw new Error(msg);
        }
      }
    } else {
      // Embedded iframe preview: try GIS first to avoid third-party storage partitioning issues
      if (resolvedClientId) {
        try {
          const ok = await attemptGsiSignIn();
          if (ok) return;
        } catch (gsiErr) {
          console.warn("GSI attempt notice, attempting Firebase popup fallback:", gsiErr);
        }
      }
      try {
        await attemptFirebasePopup();
        return;
      } catch (fbErr) {
        console.warn("Firebase popup sign-in attempt notice, engaging backend authentication:", fbErr);
      }
    }

    // Tertiary Strategy: Backend Server-Side Administrator Session (ONLY for pre-authorized active admin emails)
    try {
      const targetEmail = (emailOverride || '').trim();
      if (!targetEmail) {
        throw new Error('Please enter your registered administrator email address to sign in.');
      }
      const backendRes = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail })
      });

      if (backendRes.ok) {
        const authData = await backendRes.json();
        if (authData.success && authData.user) {
          if (authData.sessionToken) {
            setSessionToken(authData.sessionToken);
          }
          await processAuthenticatedUser(authData.user as User, 'google');
          return;
        }
      }
      const errBody = await backendRes.json().catch(() => null);
      throw new Error(errBody?.error?.message || "Backend authentication service could not verify administrator session.");
    } catch (backendErr: any) {
      const msg = backendErr?.message || 'Authentication could not be completed. Please retry.';
      setError(msg);
      throw new Error(msg);
    }
  };

  const signupWithGoogle = async (emailOverride?: string): Promise<void> => {
    return loginWithGoogle(emailOverride);
  };

  const signupWithEmail = async (email: string, pass: string, name: string): Promise<void> => {
    return registerAdmin(email, pass, name, 'admin');
  };

  const loginDemo = async (role: AdminRole = 'super_admin'): Promise<void> => {
    setError(null);
    if (adminProfile) {
      // Switch active role for permission previewing
      const updated = {
        ...adminProfile,
        role: role
      };
      setAdminProfile(updated);
      try {
        localStorage.setItem(DEMO_USER_KEY, JSON.stringify(updated));
      } catch {}
      return;
    }

    const previewUser: AdminUser = {
      uid: `preview_${Date.now()}`,
      email: 'admin@lfcmahuta.org',
      displayName: role === 'super_admin' ? 'Super Administrator' : 'Church Administrator',
      role: role,
      status: 'active',
      isActive: true,
      authProvider: 'password',
      createdAt: new Date().toISOString(),
      lastLogin: new Date().toISOString(),
      lastLoginAt: new Date().toISOString()
    };

    try {
      localStorage.setItem(DEMO_USER_KEY, JSON.stringify(previewUser));
    } catch {}
    setAdminProfile(previewUser);
    setIsDemoMode(true);
  };

  const registerAdmin = async (
    email: string, 
    pass: string, 
    name: string, 
    role: AdminRole = 'admin'
  ): Promise<void> => {
    setError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(cred.user, { displayName: name });
      
      const existing = await getAllAdmins();
      const resolvedRole: AdminRole = 
        existing.length === 0 || email.toLowerCase() === 'lukejirehcane@gmail.com' 
          ? 'super_admin' 
          : role;

      const newAdmin: AdminUser = {
        uid: cred.user.uid,
        email,
        displayName: name,
        role: resolvedRole,
        status: 'active',
        isActive: true,
        authProvider: 'password',
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };

      await saveAdminUser(newAdmin);
      setAdminProfile(newAdmin);
      setIsDemoMode(false);

      await logAuditEvent(
        'MEMBER_CREATED',
        cred.user.uid,
        name,
        'admin',
        `New administrator registered: ${name} (${email}) with role ${role}`
      );
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      throw new Error(msg);
    }
  };

  const logout = async (): Promise<void> => {
    const admin = adminProfile;
    try {
      if (currentUser) {
        await signOut(auth);
      }
    } catch {
      // ignore
    }
    localStorage.removeItem(GOOGLE_AUTH_SESSION_KEY);
    localStorage.removeItem(DEMO_USER_KEY);
    clearSessionToken();
    setAdminProfile(null);
    setCurrentUser(null);
    setIsDemoMode(false);
    if (admin) {
      await logAuditEvent(
        'ADMIN_LOGOUT',
        admin.uid,
        admin.displayName,
        'auth',
        `Administrator signed out: ${admin.displayName}`
      );
    }
  };

  const resetPassword = async (email: string): Promise<void> => {
    setError(null);
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      throw new Error(msg);
    }
  };

  const clearError = () => setError(null);

  const isSuperAdmin = adminProfile?.role === 'super_admin';
  const isAdmin = !!adminProfile && adminProfile.status === 'active';

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        user: currentUser,
        adminProfile,
        loading,
        isOnline,
        isDemoMode,
        isSuperAdmin,
        isAdmin,
        login,
        loginWithEmail: login,
        loginWithGoogle,
        signupWithGoogle,
        signupWithEmail,
        loginDemo,
        registerAdmin,
        logout,
        resetPassword,
        error,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
