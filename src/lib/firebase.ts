import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { 
  getAuth, 
  Auth, 
  setPersistence, 
  browserLocalPersistence,
  GoogleAuthProvider
} from 'firebase/auth';
import { 
  initializeFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager, 
  getFirestore, 
  Firestore,
  setLogLevel
} from 'firebase/firestore';
import { getStorage, FirebaseStorage } from 'firebase/storage';
import firebaseConfigJson from '../../firebase-applet-config.json';
import { sanitizeErrorMessage } from './errorSanitizer';

const metaEnv = (import.meta as unknown as { env?: Record<string, string> }).env || {};

const cleanEnv = (val?: string): string => (typeof val === 'string' ? val.trim() : '');

// Client-side Firebase configuration: environment variables take priority over bundled applet config
// so external deployments (e.g., Vercel) always target their configured Firebase project.
const firebaseConfig = {
  apiKey: cleanEnv(metaEnv.VITE_FIREBASE_API_KEY) || firebaseConfigJson.apiKey || "",
  authDomain: cleanEnv(metaEnv.VITE_FIREBASE_AUTH_DOMAIN) || firebaseConfigJson.authDomain || "",
  projectId: cleanEnv(metaEnv.VITE_FIREBASE_PROJECT_ID) || firebaseConfigJson.projectId || "",
  storageBucket: cleanEnv(metaEnv.VITE_FIREBASE_STORAGE_BUCKET) || firebaseConfigJson.storageBucket || "",
  messagingSenderId: cleanEnv(metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID) || firebaseConfigJson.messagingSenderId || "",
  appId: cleanEnv(metaEnv.VITE_FIREBASE_APP_ID) || firebaseConfigJson.appId || ""
};

let app: FirebaseApp;
if (!getApps().length) {
  app = initializeApp(firebaseConfig);
} else {
  app = getApp();
}

export const auth: Auth = getAuth(app);

// Configure Google Auth Provider
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({
  prompt: 'select_account'
});

// Enable robust browser local persistence for Auth
try {
  setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.warn("Auth persistence notice:", err);
  });
} catch (e) {
  console.warn("Could not set auth persistence:", e);
}

// Initialize Firestore with multi-tab offline cache and ignoreUndefinedProperties
let firestoreDb: Firestore;
const configWithDbId = firebaseConfigJson as { firestoreDatabaseId?: string; projectId?: string };
const envProjectId = cleanEnv(metaEnv.VITE_FIREBASE_PROJECT_ID);
const isOverridingProject = Boolean(
  envProjectId &&
  envProjectId !== configWithDbId.projectId
);
const databaseId =
  cleanEnv(metaEnv.VITE_FIREBASE_DATABASE_ID) ||
  (isOverridingProject ? "(default)" : (configWithDbId.firestoreDatabaseId || "(default)"));

try {
  firestoreDb = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    experimentalForceLongPolling: true,
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  }, databaseId !== "(default)" ? databaseId : undefined);
} catch {
  // If already initialized or fallback
  firestoreDb = getFirestore(app, databaseId !== "(default)" ? databaseId : undefined);
}

// Silence internal SDK connection retries so harmless offline fallbacks don't log unhandled errors
try {
  setLogLevel('silent');
} catch {
  // ignore
}

export const db: Firestore = firestoreDb;

// Initialize Storage with fallback
let storageInstance: FirebaseStorage;
try {
  storageInstance = getStorage(app);
} catch (e) {
  console.warn("Firebase storage init notice:", e);
  storageInstance = getStorage(app);
}

export const storage = storageInstance;

export const formatFirebaseError = (error: unknown): string => {
  if (!error) return "An unexpected error occurred. Please try again.";
  const errObj = error as { code?: string; message?: string };
  const code = errObj.code || "";
  const message = errObj.message || "";

  switch (code) {
    case 'auth/popup-closed-by-user':
      return "Google sign-in was canceled before completion.";
    case 'auth/popup-blocked':
      return "The Google sign-in window was blocked by your browser. Please allow popups for this site.";
    case 'auth/cancelled-popup-request':
      return "Another Google sign-in request is already in progress.";
    case 'auth/account-exists-with-different-credential':
      return "An account already exists with this email using a different sign-in method.";
    case 'auth/operation-not-allowed':
      return "Google sign-in is not enabled in Firebase Authentication. Please check Firebase console settings.";
    case 'auth/unauthorized-domain':
      return "This domain is not authorized for Google Sign-In in Firebase. Add this domain in Firebase Console under Authentication > Settings > Authorized Domains.";
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return "Invalid email address or password. Please verify your credentials.";
    case 'auth/invalid-email':
      return "Please enter a valid email address.";
    case 'auth/user-disabled':
      return "This administrator account has been suspended. Please contact the Super Admin.";
    case 'auth/email-already-in-use':
      return "An administrator account with this email already exists.";
    case 'auth/weak-password':
      return "Password should be at least 6 characters long.";
    case 'auth/network-request-failed':
      return "Could not connect to Google Authentication servers. Please allow popups for this site or retry.";
    case 'permission-denied':
      return "You do not have administrative permission to perform this action.";
    case 'unavailable':
      return "The church database is temporarily unreachable. Changes are saved locally and will sync when reconnected.";
    case 'storage/unauthorized':
      return "Access denied to photo storage. Please ensure you are logged in.";
    case 'storage/canceled':
      return "Photo upload was canceled.";
    case 'storage/quota-exceeded':
      return "Storage quota exceeded. Please contact your system administrator.";
    default:
      if (message.toLowerCase().includes("offline")) {
        return "You are currently offline. Changes will sync once internet connection is restored.";
      }
      return sanitizeErrorMessage(error, "An unexpected error occurred. Please try again.");
  }
};
