/**
 * Smartan Rehab - Firestore client auth bridge
 *
 * The Firestore client SDK needs its own `request.auth`, but
 * `lib/firebase/client.ts` keeps that auth in memory only so it can't drift
 * from the session cookie - which also means it doesn't survive a reload.
 * Without this, every Firestore listener a dashboard page opens right after
 * a fresh page load fails with `permission-denied`, because the client
 * genuinely has no authenticated user yet even though the cookie is valid.
 *
 * This exchanges the verified session cookie for a fresh custom token and
 * signs the client SDK in with it, once per mount, before callers start
 * their listeners.
 */

'use client';

import { useEffect, useState } from 'react';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '@/lib/firebase/client';

/** Resolves once the client SDK has a Firestore-facing auth for `uid` (or has given up trying). */
export function useFirestoreAuth(uid: string): boolean {
  const [ready, setReady] = useState(() => auth.currentUser?.uid === uid);

  useEffect(() => {
    if (auth.currentUser?.uid === uid) {
      setReady(true);
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const response = await fetch('/api/auth/firestore-token', { method: 'POST' });
        if (!response.ok) throw new Error(`Token endpoint returned ${response.status}`);
        const { token } = await response.json();
        await signInWithCustomToken(auth, token);
      } catch (error) {
        // Fail open: the dashboard itself is still authenticated by the
        // session cookie. Only Firestore listeners will keep failing, which
        // is the state we were already in - not worse than before.
        console.error('[useFirestoreAuth] Could not authenticate the Firestore client SDK:', error);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [uid]);

  return ready;
}
