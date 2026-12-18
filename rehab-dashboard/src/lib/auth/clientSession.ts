/**
 * Smartan Rehab - Client session helpers
 *
 * The browser no longer owns the session. `signIn` exchanges credentials for a
 * Firebase ID token, hands it to /api/auth/session, and the server sets both
 * cookies - the httpOnly `smartan_session` it will actually verify, and the
 * `user_role` hint `src/proxy.ts` routes on.
 *
 * Nothing is cached in the browser. The signed-in user reaches client
 * components through `CurrentUserProvider`, fed by the server from the
 * verified session cookie.
 *
 * An earlier version mirrored the user into localStorage so the UI could
 * render instantly. That gave the app a second notion of "signed in" which
 * drifted from the cookie: when localStorage was empty but the cookie was
 * valid, the dashboard redirected to sign-in while the proxy redirected
 * straight back, and the two bounced. One source of truth avoids that
 * entirely.
 */

import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase/client';
import type { Role } from '@/config/rbac';
import { SESSION_COOKIE, ROLE_COOKIE } from './cookies';

export { SESSION_COOKIE, ROLE_COOKIE };

/** What `signIn` reports back, so the caller knows where to redirect. */
export interface ClientUser {
  email: string;
  userType: Role;
  isAuthenticated: boolean;
}

/** Firebase error codes are precise but unreadable. Translate the common ones. */
function messageForAuthError(code: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-email':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      // Deliberately identical for all four, so the form cannot be used to
      // discover which email addresses have accounts.
      return 'Invalid email or password. Please try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact your administrator.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    default:
      return 'Unable to sign in right now. Please try again.';
  }
}

/**
 * Sign in and establish a server session.
 *
 * Returns the user's real role, which comes from their token claim - not from
 * whichever tab they had selected on the sign-in form. Callers should redirect
 * based on what comes back here.
 */
export async function signIn(email: string, password: string): Promise<ClientUser> {
  let idToken: string;

  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    idToken = await credential.user.getIdToken();
  } catch (error) {
    const code = (error as { code?: string })?.code ?? '';
    throw new Error(messageForAuthError(code));
  }

  const response = await fetch('/api/auth/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    // The Firebase credential was good but we could not open a session - most
    // often a missing role claim. Do not leave the SDK half-signed-in.
    await signOut(auth).catch(() => {});
    throw new Error(body?.error ?? 'Unable to start your session. Please try again.');
  }

  const user: ClientUser = {
    email: body.user.email || email,
    userType: body.user.role,
    isAuthenticated: true,
  };

  return user;
}

/** End the session on the server, in Firebase, and locally. */
export async function signOutUser(): Promise<void> {
  await fetch('/api/auth/session', { method: 'DELETE' }).catch(() => {});
  await signOut(auth).catch(() => {});
}



