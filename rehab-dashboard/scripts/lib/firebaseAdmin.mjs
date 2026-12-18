/**
 * Shared Admin SDK setup for the scripts in this folder.
 *
 * These run in plain Node, not in Next, so they cannot import
 * `src/lib/firebase/admin.ts` - that module is marked `server-only`, which
 * throws outside a server bundle. They load the same env vars instead.
 */

// @next/env is CommonJS and its named exports are not statically detectable
// from ESM, so pull them off the default export.
import nextEnv from '@next/env';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

// Reads .env / .env.local exactly the way `next dev` does, so a credential
// that works here works in the app.
nextEnv.loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

export const ROLES = ['doctor', 'physio', 'patient'];

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`\nMissing ${name}. Fill it in .env at the project root, then re-run.`);
    process.exit(1);
  }
  return value;
}

if (!getApps().length) {
  initializeApp({
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    credential: cert({
      projectId: requireEnv('FIREBASE_PROJECT_ID'),
      clientEmail: requireEnv('FIREBASE_CLIENT_EMAIL'),
      privateKey: requireEnv('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n'),
    }),
  });
}

export const adminAuth = getAuth();

/**
 * Create the user if they do not exist, then stamp their role custom claim.
 * Safe to re-run: it converges on the requested state rather than failing.
 *
 * @param {string} email
 * @param {string} role      one of ROLES
 * @param {string} [password] set only when creating, or when resetting
 */
export async function provisionUser(email, role, password) {
  if (!ROLES.includes(role)) {
    throw new Error(`Invalid role "${role}". Expected one of: ${ROLES.join(', ')}`);
  }

  let user;
  try {
    user = await adminAuth.getUserByEmail(email);
    if (password) {
      await adminAuth.updateUser(user.uid, { password });
    }
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
    if (!password) {
      throw new Error(`${email} does not exist. Pass a password to create it.`);
    }
    user = await adminAuth.createUser({ email, password, emailVerified: true });
  }

  // Merge rather than replace, so this never clobbers other claims later on.
  await adminAuth.setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), role });

  // Any session opened before the claim changed still carries the old one.
  await adminAuth.revokeRefreshTokens(user.uid);

  return { uid: user.uid, email, role };
}
