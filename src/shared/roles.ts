/**
 * Roles, and where each one lands.
 *
 * A role is collection membership, not a token claim: `physios/{uid}` exists or
 * it does not. See docs/ARCHITECTURE.md.
 *
 * This file imports nothing. It is read by client components, by the proxy and
 * by server code alike, so it must never pull in the Admin SDK - directly or
 * transitively. Version 1 had a server-only module exporting a constant, and a
 * single client import of it produced 53 build errors.
 */

export const ROLES = {
  PHYSIO: 'physio',
  DOCTOR: 'doctor',
  PATIENT: 'patient',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

/** Cookie holding the session. httpOnly: the credential itself. */
export const SESSION_COOKIE = 'smartan_session';

/**
 * Cookie holding the role the user is currently acting as.
 *
 * Readable by JavaScript on purpose, so `proxy.ts` can route without a round
 * trip. It is forgeable, so it decides only where someone is *pointed*, never
 * what they may see. Every server entry point re-checks the real role.
 *
 * Still named `user_role` rather than the spec's `active_role`: renaming it
 * would drop the hint for every signed-in session at once. It is only a hint,
 * so nobody would be signed out, but everyone would take one extra redirect.
 * Rename it in the phase that moves the v1 routes, when sessions turn over
 * anyway.
 */
export const ACTIVE_ROLE_COOKIE = 'user_role';

/** Where a role goes when it has no more specific destination. */
export function homePathFor(role: Role): string {
  if (role === ROLES.PHYSIO) return '/dashboard/physio';
  if (role === ROLES.DOCTOR) return '/dashboard/admin';
  // Patients use the mobile app; the web dashboard has nothing for them.
  return SIGN_IN_PATH;
}

/**
 * The sign-in route. It serves everyone; it is named for the physiotherapist
 * because that is who signs in here in practice. Admins have their own page at
 * /sign-in/admin, and the version 1 path /sign-in/doctor redirects there (see
 * next.config.ts), so bookmarks and already-sent invite emails still work.
 */
export const SIGN_IN_PATH = '/sign-in/physio';

/**
 * Appended when the server rejects a session cookie the browser still holds.
 *
 * Without it the two layers disagree forever: the proxy sees a cookie and
 * believes the user is signed in, the page verifies it and finds they are not,
 * so each bounces the request back to the other. The marker tells the proxy to
 * clear the stale cookies instead of redirecting.
 */
export const EXPIRED_PARAM = 'expired';
export const signInExpiredUrl = () => `${SIGN_IN_PATH}?${EXPIRED_PARAM}=1`;
