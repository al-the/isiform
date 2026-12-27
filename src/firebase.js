import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
const localConfigModules = import.meta.glob('../firebase-applet-config.json', { eager: true });
const fileFirebaseConfig =
  localConfigModules['../firebase-applet-config.json']?.default ||
  localConfigModules['../firebase-applet-config.json'] ||
  {};

const firebaseConfig = {
  apiKey: import.meta.env?.VITE_FIREBASE_API_KEY || fileFirebaseConfig.apiKey || '',
  authDomain: import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN || fileFirebaseConfig.authDomain || '',
  projectId: import.meta.env?.VITE_FIREBASE_PROJECT_ID || fileFirebaseConfig.projectId || '',
  storageBucket:
    import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET || fileFirebaseConfig.storageBucket || '',
  messagingSenderId:
    import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    fileFirebaseConfig.messagingSenderId ||
    '',
  appId: import.meta.env?.VITE_FIREBASE_APP_ID || fileFirebaseConfig.appId || '',
  firestoreDatabaseId:
    import.meta.env?.VITE_FIREBASE_DATABASE_ID ||
    fileFirebaseConfig.firestoreDatabaseId ||
    '(default)',
};

// Normalize 127.0.0.1 to localhost on page load so Firebase Auth domain matching succeeds
if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
  const normalizedUrl = new URL(window.location.href);
  normalizedUrl.hostname = 'localhost';
  window.location.replace(normalizedUrl.toString());
}

const app = initializeApp(firebaseConfig);
export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
export const auth = getAuth(app);

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authenticated: Boolean(u),
  };
  console.error('Firestore Error:', errInfo);
  throw new Error(errInfo.error);
}

export function getStandaloneBrowserUrl() {
  if (typeof window === 'undefined') return '';
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') {
    u.hostname = 'localhost';
  }
  return u.toString();
}

export function isEmbeddedIframe() {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);

export async function signInWithGoogle() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return { user: null, needsStandaloneWindow: true, standaloneUrl: standaloneUrl.toString() };
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    return { user: cred.user, needsStandaloneWindow: false, standaloneUrl: standaloneUrl.toString() };
  } catch (err) {
    const code = err?.code || '';
    if (POPUP_FALLBACK_CODES.has(code) || isEmbeddedIframe()) {
      return {
        user: null,
        needsStandaloneWindow: true,
        standaloneUrl: standaloneUrl.toString(),
        error: err?.message || 'Popup sign-in requires opening the app in a browser tab.',
      };
    }
    throw err;
  }
}

export async function signOutUser() {
  await signOut(auth);
}
