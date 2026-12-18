/**
 * Smartan Rehab - Firebase Admin SDK (server only)
 *
 * `server-only` makes importing this from a client component a build error
 * rather than a silent leak of the service-account key into the browser
 * bundle. Nothing outside the auth and data layers should import it directly.
 *
 * Initialisation is deliberately lazy. Doing it at module scope meant a
 * missing or malformed environment variable threw while the module was being
 * imported, which takes the whole route down before any handler runs - the
 * caller then gets an opaque HTML 500 with nothing to act on. Deferring it to
 * first use puts the failure inside the handler's try/catch, where it becomes
 * a readable message.
 */

import 'server-only';

import { initializeApp, getApps, getApp, cert, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';

/** Thrown when the service-account configuration is missing or unusable. */
export class AdminConfigError extends Error {}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new AdminConfigError(
      `${name} is not set on the server. Add it to the environment (locally: .env at the ` +
        'project root; on Vercel: Project Settings > Environment Variables) and redeploy.'
    );
  }
  return value;
}

/**
 * Restore the newlines in a PEM private key.
 *
 * The key is one line with `\n` escapes in some places and a real multi-line
 * value in others, depending on how it was pasted. Hosting dashboards commonly
 * truncate a multi-line value at the first newline, so check the result looks
 * like a whole key rather than letting `cert()` fail with "Failed to parse
 * private key", which says nothing about where the value came from.
 */
function readPrivateKey(): string {
  const raw = requireEnv('FIREBASE_PRIVATE_KEY');

  // Some dashboards wrap the whole value in quotes; strip a matched pair.
  const unquoted =
    (raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))
      ? raw.slice(1, -1)
      : raw;

  const key = unquoted.replace(/\\n/g, '\n');

  if (!key.includes('BEGIN PRIVATE KEY') || !key.includes('END PRIVATE KEY')) {
    throw new AdminConfigError(
      'FIREBASE_PRIVATE_KEY does not look like a complete PEM key - it is missing its BEGIN or ' +
        'END line. This usually means a multi-line value was truncated when it was pasted. ' +
        'Store it as a single line with literal \\n escapes instead.'
    );
  }

  return key;
}

function initAdminApp(): App {
  if (getApps().length) return getApp();

  return initializeApp({
    credential: cert({
      projectId: requireEnv('FIREBASE_PROJECT_ID'),
      clientEmail: requireEnv('FIREBASE_CLIENT_EMAIL'),
      privateKey: readPrivateKey(),
    }),
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  });
}

let auth: Auth | null = null;
let db: Firestore | null = null;
let storage: Storage | null = null;

function realAuth(): Auth {
  if (!auth) auth = getAuth(initAdminApp());
  return auth;
}

function realDb(): Firestore {
  if (!db) db = getFirestore(initAdminApp());
  return db;
}

function realStorage(): Storage {
  if (!storage) storage = getStorage(initAdminApp());
  return storage;
}

/**
 * Initialise on first property access, so `adminAuth.verifyIdToken(...)` reads
 * the same as before at every call site while the work happens inside the
 * caller's error handling.
 */
function lazy<T extends object>(resolve: () => T): T {
  return new Proxy({} as T, {
    get(_target, property) {
      const instance = resolve();
      const value = Reflect.get(instance as object, property);
      return typeof value === 'function' ? value.bind(instance) : value;
    },
  });
}

export const adminAuth: Auth = lazy(realAuth);
export const adminDb: Firestore = lazy(realDb);
export const adminStorage: Storage = lazy(realStorage);

/** The project's default Storage bucket (NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET). */
export const adminBucket = () => getStorage(initAdminApp()).bucket();
