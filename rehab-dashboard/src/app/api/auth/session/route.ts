/**
 * Smartan Rehab - Session endpoint
 *
 * POST   trade a Firebase ID token for an httpOnly session cookie
 * DELETE end the session and revoke the user's refresh tokens
 *
 * This is the only bridge between the browser's Firebase SDK and our server
 * session. `src/proxy.ts` skips /api, so these routes are reachable while
 * signed out - which they have to be.
 */

import { NextResponse } from 'next/server';
import { createSession, destroySession, SessionError } from '@/lib/auth/session';
import { AdminConfigError } from '@/lib/firebase/admin';
import { getOrIssuePhysioCode } from '@/lib/patients/physioCodes';

export async function POST(request: Request) {
  let idToken: unknown;

  try {
    ({ idToken } = await request.json());
  } catch {
    return NextResponse.json({ error: 'Expected a JSON body.' }, { status: 400 });
  }

  if (typeof idToken !== 'string' || !idToken) {
    return NextResponse.json({ error: 'Missing idToken.' }, { status: 400 });
  }

  try {
    const user = await createSession(idToken);

    // Every physiotherapist has a practice code. One who joined before codes
    // were issued at sign-up gets theirs here; for everyone else this is a
    // single read. It never blocks signing in.
    if (user.roles.includes('physio')) {
      await getOrIssuePhysioCode(user.uid).catch((error) => {
        console.error('[auth/session] could not issue a join code for', user.uid, error);
      });
    }

    return NextResponse.json({ user });
  } catch (error) {
    if (error instanceof SessionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    // A misconfigured server is worth saying out loud: the person signing in
    // cannot fix it, but whoever reads the logs can, and "try again shortly"
    // would send them round a loop that never resolves.
    if (error instanceof AdminConfigError) {
      console.error('[auth/session] server is misconfigured:', error.message);
      return NextResponse.json(
        { error: `Sign-in is not configured on the server. ${error.message}` },
        { status: 500 }
      );
    }

    console.error('[auth/session] failed to create session', error);
    return NextResponse.json(
      { error: 'Sign-in is unavailable right now. Please try again shortly.' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    await destroySession();
  } catch (error) {
    console.error('[auth/session] failed to destroy session', error);
  }

  // Always report success: the browser must clear its local state either way,
  // and a failed sign-out should never strand someone on a dashboard.
  return NextResponse.json({ ok: true });
}
