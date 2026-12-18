/**
 * Smartan Rehab - Firebase client SDK (browser)
 *
 * The browser's only job in our auth flow is to exchange an email + password
 * for a Firebase ID token, which it immediately hands to `/api/auth/session`.
 * The server mints a session cookie from that token, and from then on the
 * cookie is the source of truth. See `src/lib/auth/session.ts`.
 *
 * NEXT_PUBLIC_ values are inlined into the browser bundle. That is fine - the
 * Firebase web config is not a secret. What protects the project is Firebase
 * Auth and your security rules, not the obscurity of these values.
 */

import { initializeApp, getApps, getApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, inMemoryPersistence, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';

export const firebaseConfig: FirebaseOptions = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/**
 * `getApps()` guard keeps dev HMR from re-initializing on every save, which
 * Firebase treats as a duplicate-app error.
 */
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(app);
export const db: Firestore = getFirestore(app);

/**
 * Deliberately do NOT persist auth state in the browser.
 *
 * Firebase defaults to IndexedDB persistence, which would give us a second,
 * independent notion of "signed in" that drifts from our session cookie - sign
 * out server-side and the client still believes it is authenticated. With
 * in-memory persistence the cookie is the only session that outlives a reload.
 */
void auth.setPersistence(inMemoryPersistence);

export default app;
