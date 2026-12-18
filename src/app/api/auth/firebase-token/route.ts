/**
 * Smartan Rehab - Firebase sign-in for the browser's live listeners
 *
 * GET  a Firebase custom token for the user this session cookie belongs to
 *
 * The session cookie is the only real session. But the dashboard's live
 * listeners (notifications, and later chat) read Firestore straight from the
 * browser, where the security rules check `request.auth` - and the browser's
 * Firebase SDK keeps no sign-in of its own (see src/lib/firebase/client.ts).
 * This hands it one, for the SAME user the server has already verified, so the
 * rules see who is asking.
 *
 * The cookie is checked exactly as a page checks it - signature, revocation,
 * and a role - so a signed-out, revoked or unprovisioned account gets nothing.
 */

import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { adminAuth } from '@/lib/firebase/admin';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  }

  try {
    const token = await adminAuth.createCustomToken(user.uid);
    // Never cached anywhere: it is a credential.
    return NextResponse.json({ token }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[auth/firebase-token] could not mint a token', error);
    return NextResponse.json({ error: 'Could not start live updates.' }, { status: 500 });
  }
}
