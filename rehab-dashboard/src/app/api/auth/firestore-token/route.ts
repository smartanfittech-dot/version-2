/**
 * Smartan Rehab - Firestore bridge token
 *
 * `lib/firebase/client.ts` deliberately keeps the browser's Firebase Auth
 * state in memory only, so it cannot outlive a reload and drift from the
 * session cookie (see that file's comment). But the Firestore client SDK
 * still needs its own `request.auth` for security rules to let it read
 * anything - a page reload otherwise leaves it signed out even though the
 * cookie is still valid, and every listener gets `permission-denied`.
 *
 * This mints a short-lived custom token for whoever the session cookie
 * verifies as, so the client can re-establish that Firestore-facing auth on
 * every load without a second persisted "signed in" state: the token is
 * derived fresh from the cookie each time, never cached.
 */

import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { adminAuth } from '@/lib/firebase/admin';

export async function POST() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  }

  try {
    const token = await adminAuth.createCustomToken(user.uid);
    return NextResponse.json({ token });
  } catch (error) {
    console.error('[auth/firestore-token] failed to mint a custom token', error);
    return NextResponse.json({ error: 'Could not authenticate with Firestore.' }, { status: 500 });
  }
}
