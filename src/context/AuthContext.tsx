import React, { createContext, useContext, useEffect, useState } from 'react';
import { 
  User, 
  signInWithEmailAndPassword, 
  signInWithPopup,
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
  loginWithGoogle: () => Promise<void>;
  signupWithGoogle: () => Promise<void>;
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
          let profile = await getAdminProfile(user.uid);
          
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
            // Check suspension
            if (profile.status === 'suspended' || profile.isActive === false) {
              console.warn("Suspended user session detected");
            }
            setAdminProfile(profile);
          } else {
            // Check existing admins count to decide default role
            const existingAdmins = await getAllAdmins();
            const isFirstSuperUser = existingAdmins.length === 0 || user.email?.toLowerCase() === 'lukejirehcane@gmail.com';
            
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

  const login = async (email: string, pass: string): Promise<void> => {
    setError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, pass);
      const profile = await getAdminProfile(cred.user.uid);
      if (profile) {
        if (profile.status === 'suspended' || profile.isActive === false) {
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

  const loginWithGoogle = async (): Promise<void> => {
    setError(null);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const user = result.user;
      
      let profile = await getAdminProfile(user.uid);
      if (!profile && user.email) {
        const preAuth = await findAdminByEmail(user.email);
        if (preAuth) {
          profile = {
            ...preAuth,
            uid: user.uid,
            displayName: user.displayName || preAuth.displayName,
            photoURL: user.photoURL || preAuth.photoURL,
            authProvider: 'google',
            lastLogin: new Date().toISOString(),
            lastLoginAt: new Date().toISOString()
          };
          await saveAdminUser(profile);
        }
      }

      if (profile) {
        if (profile.status === 'suspended' || profile.isActive === false) {
          await signOut(auth);
          throw new Error("This administrator account has been disabled. Please contact the Super Admin.");
        }
        const updated = {
          ...profile,
          photoURL: user.photoURL || profile.photoURL,
          lastLogin: new Date().toISOString(),
          lastLoginAt: new Date().toISOString()
        };
        await saveAdminUser(updated);
        setAdminProfile(updated);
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
          authProvider: 'google',
          createdAt: new Date().toISOString(),
          lastLogin: new Date().toISOString(),
          lastLoginAt: new Date().toISOString()
        };
        await saveAdminUser(newProfile);
        setAdminProfile(newProfile);
      }

      setIsDemoMode(false);
      localStorage.removeItem(DEMO_USER_KEY);
      setCurrentUser(user);

      await logAuditEvent(
        'ADMIN_LOGIN',
        user.uid,
        user.displayName || user.email || 'Google User',
        'auth',
        `Administrator authenticated with Google Account: ${user.email}`
      );
    } catch (err) {
      const msg = formatFirebaseError(err);
      setError(msg);
      throw new Error(msg);
    }
  };

  const signupWithGoogle = async (): Promise<void> => {
    return loginWithGoogle();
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
    localStorage.removeItem(DEMO_USER_KEY);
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
