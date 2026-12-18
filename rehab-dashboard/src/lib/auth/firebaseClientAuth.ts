/**
 * Signs the browser's Firebase SDK in as the dashboard's signed-in user, so
 * listeners that read Firestore directly pass the security rules.
 *
 * The browser keeps no Firebase sign-in of its own (in-memory persistence, see
 * src/lib/firebase/client.ts), so every page load starts signed out. The first
 * listener to call this fetches a custom token from /api/auth/firebase-token -
 * which checks the session cookie - and signs in; every other caller shares
 * that one request.
 */

'use client';

import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '@/lib/firebase/client';

let pending: Promise<void> | null = null;
let pendingFor: string | null = null;

export function ensureFirebaseAuth(uid: string): Promise<void> {
  if (auth.currentUser?.uid === uid) return Promise.resolve();
  if (pending && pendingFor === uid) return pending;

  pendingFor = uid;
  pending = (async () => {
    const response = await fetch('/api/auth/firebase-token', { cache: 'no-store' });
    if (!response.ok) throw new Error(`Live updates are unavailable (${response.status}).`);
    const { token } = (await response.json()) as { token: string };
    await signInWithCustomToken(auth, token);
  })().catch((error) => {
    // Let the next caller try again rather than caching a failure forever.
    pending = null;
    pendingFor = null;
    throw error;
  });

  return pending;
}
