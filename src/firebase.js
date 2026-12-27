import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const localConfigModules = import.meta.glob('../firebase-applet-config.json', { eager: true });
const fileFirebaseConfig =
  localConfigModules['../firebase-applet-config.json']?.default ||
  localConfigModules['../firebase-applet-config.json'] ||
  {};

// Access import.meta.env.VITE_* directly (without optional chaining) so Vite statically replaces build-time env vars.
const staticFirebaseConfig = {
  apiKey: String(import.meta.env.VITE_FIREBASE_API_KEY || fileFirebaseConfig.apiKey || '').trim(),
  authDomain: String(
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || fileFirebaseConfig.authDomain || ''
  ).trim(),
  projectId: String(
    import.meta.env.VITE_FIREBASE_PROJECT_ID || fileFirebaseConfig.projectId || ''
  ).trim(),
  storageBucket: String(
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || fileFirebaseConfig.storageBucket || ''
  ).trim(),
  messagingSenderId: String(
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
      fileFirebaseConfig.messagingSenderId ||
      ''
  ).trim(),
  appId: String(import.meta.env.VITE_FIREBASE_APP_ID || fileFirebaseConfig.appId || '').trim(),
  firestoreDatabaseId: String(
    import.meta.env.VITE_FIREBASE_DATABASE_ID ||
      fileFirebaseConfig.firestoreDatabaseId ||
      '(default)'
  ).trim(),
};

// Normalize 127.0.0.1 to localhost on page load so Firebase Auth domain matching succeeds
if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
  const normalizedUrl = new URL(window.location.href);
  normalizedUrl.hostname = 'localhost';
  window.location.replace(normalizedUrl.toString());
}

function hasValidFirebaseConfig(cfg) {
  return Boolean(
    cfg &&
      typeof cfg.apiKey === 'string' &&
      cfg.apiKey.trim() &&
      typeof cfg.projectId === 'string' &&
      cfg.projectId.trim()
  );
}

export let app = null;
export let db = null;
export let auth = null;

function initializeFirebaseServices(cfg) {
  if (app && db && auth) return { app, db, auth };
  if (!hasValidFirebaseConfig(cfg)) return null;
  try {
    const existingApps = getApps();
    const firebaseApp = existingApps.length > 0 ? existingApps[0] : initializeApp(cfg);
    const firestoreDb =
      cfg.firestoreDatabaseId && cfg.firestoreDatabaseId !== '(default)'
        ? getFirestore(firebaseApp, cfg.firestoreDatabaseId)
        : getFirestore(firebaseApp);
    const firebaseAuth = getAuth(firebaseApp);
    app = firebaseApp;
    db = firestoreDb;
    auth = firebaseAuth;
    return { app, db, auth };
  } catch (err) {
    console.error('Firebase initialization failed:', err);
    app = null;
    db = null;
    auth = null;
    return null;
  }
}

// Initialize synchronously when build-time config is bundled; otherwise defer to runtime hydration
// so public routes like /r/:id never crash to a blank screen if static config is absent.
if (hasValidFirebaseConfig(staticFirebaseConfig)) {
  initializeFirebaseServices(staticFirebaseConfig);
}

let runtimeInitPromise = null;

export async function ensureFirebaseReady() {
  if (auth && db) {
    return { app, auth, db, ready: true };
  }
  if (typeof window === 'undefined') {
    return { app: null, auth: null, db: null, ready: false };
  }
  if (!runtimeInitPromise) {
    runtimeInitPromise = (async () => {
      try {
        const resp = await fetch('/api/public/firebase-config', {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (!resp.ok) {
          return { app: null, auth: null, db: null, ready: false };
        }
        const data = await resp.json().catch(() => null);
        const runtimeConfig = {
          apiKey: String(data?.apiKey || '').trim(),
          authDomain: String(data?.authDomain || '').trim(),
          projectId: String(data?.projectId || '').trim(),
          storageBucket: String(data?.storageBucket || '').trim(),
          messagingSenderId: String(data?.messagingSenderId || '').trim(),
          appId: String(data?.appId || '').trim(),
          firestoreDatabaseId: String(data?.firestoreDatabaseId || '(default)').trim(),
        };
        const services = initializeFirebaseServices(runtimeConfig);
        if (services) {
          return { ...services, ready: true };
        }
      } catch (err) {
        console.error('Unable to load runtime Firebase config:', err);
      }
      return { app: null, auth: null, db: null, ready: false };
    })().finally(() => {
      if (!auth || !db) {
        runtimeInitPromise = null;
      }
    });
  }
  return runtimeInitPromise;
}

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

export function handleFirestoreError(error, operationType, path) {
  const u = auth?.currentUser || null;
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

  const { auth: activeAuth } = await ensureFirebaseReady();
  if (!activeAuth) {
    throw new Error(
      'Cloud sign-in is unavailable because Firebase client configuration could not be loaded.'
    );
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(activeAuth, provider);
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
  const { auth: activeAuth } = await ensureFirebaseReady();
  if (!activeAuth) return;
  await signOut(activeAuth);
}
