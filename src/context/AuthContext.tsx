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
import { getAdminProfile, findAdminByEmail, saveAdminUser, getAllAdmins } from '../services/adminService';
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

  // Monitor network connectivity
  useEffect(() => {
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
          if (!profile && user.email) {
            const preAuth = await findAdminByEmail(user.email);
            if (preAuth) {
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

          if (profile) {
            // Check suspension
            if (profile.status === 'suspended' || profile.isActive === false) {
              console.warn("Suspended user session detected");
            }
            setAdminProfile(profile);
          } else {
            // Check existing admins count to decide default role
            const existingAdmins = await getAllAdmins();
            const isFirstUser = existingAdmins.length === 0 || existingAdmins.every(a => a.uid.startsWith('demo') || a.uid.startsWith('super_admin_lead'));
            
            const newProfile: AdminUser = {
              uid: user.uid,
              email: user.email || 'admin@gracelandchapel.org',
              displayName: user.displayName || user.email?.split('@')[0] || 'Church Administrator',
              role: isFirstUser ? 'super_admin' : 'admin',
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
        // Check if demo user is stored locally
        const demo = localStorage.getItem(DEMO_USER_KEY);
        if (demo) {
          try {
            const parsed = JSON.parse(demo);
            setAdminProfile(parsed);
            setIsDemoMode(true);
          } catch {
            setAdminProfile(null);
            setIsDemoMode(false);
          }
        } else {
          // Initialize a convenient default Super Admin session for immediate access
          const defaultSession: AdminUser = {
            uid: 'super_admin_lead',
            email: 'lead.pastor@gracelandchapel.org',
            displayName: 'Pastor David Emmanuel',
            role: 'super_admin',
            status: 'active',
            isActive: true,
            createdAt: '2021-01-01T00:00:00.000Z',
            lastLogin: new Date().toISOString()
          };
          setAdminProfile(defaultSession);
          setIsDemoMode(true);
          localStorage.setItem(DEMO_USER_KEY, JSON.stringify(defaultSession));
        }
        setCurrentUser(null);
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
        const isFirstUser = existingAdmins.length === 0 || existingAdmins.every(a => a.uid.startsWith('demo') || a.uid.startsWith('super_admin_lead'));
        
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
    const demoAdmin: AdminUser = {
      uid: role === 'super_admin' ? 'demo_super_admin' : 'demo_standard_admin',
      email: role === 'super_admin' ? 'lead.pastor@gracelandchapel.org' : 'secretary@gracelandchapel.org',
      displayName: role === 'super_admin' ? 'Pastor David Emmanuel (Super Admin)' : 'Deaconess Grace (Admin)',
      role,
      status: 'active',
      isActive: true,
      authProvider: 'demo',
      createdAt: new Date().toISOString(),
      lastLogin: new Date().toISOString()
    };
    setAdminProfile(demoAdmin);
    setIsDemoMode(true);
    localStorage.setItem(DEMO_USER_KEY, JSON.stringify(demoAdmin));
    await logAuditEvent(
      'ADMIN_LOGIN',
      demoAdmin.uid,
      demoAdmin.displayName,
      'auth',
      `Switched administrator session to: ${demoAdmin.displayName}`
    );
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
      
      const newAdmin: AdminUser = {
        uid: cred.user.uid,
        email,
        displayName: name,
        role,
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
