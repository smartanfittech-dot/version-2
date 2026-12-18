/**
 * Smartan Rehab - Session Management (Firebase)
 *
 * This is the data access layer for auth, in the sense the Next.js docs mean:
 * the one place that turns a request into a trusted user. Server components,
 * route handlers and server actions call `getCurrentUser()` here rather than
 * reading cookies themselves.
 *
 * Flow:
 *   1. Browser signs in with Firebase and gets a short-lived ID token.
 *   2. It POSTs that token to /api/auth/session.
 *   3. `createSession` verifies it and trades it for a session cookie.
 *   4. Every later request is authenticated by `getCurrentUser`.
 *
 * The user's role is their membership in a role collection, not a token claim:
 * a document at /doctors/{uid} makes you a doctor. Firestore is the single
 * source of truth, so creating an account and its record is all that onboarding
 * requires - there is no second step to forget.
 *
 * This is still safe. The uid is taken from a cryptographically verified token
 * before any lookup happens, and only the Admin SDK can write these
 * collections, so a signed-in user cannot promote themselves.
 */

import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import type { Role } from '@/config/rbac';
import { SESSION_COOKIE, ROLE_COOKIE, SESSION_MAX_AGE_SECONDS } from './cookies';

export { SESSION_COOKIE, ROLE_COOKIE, SESSION_MAX_AGE_SECONDS };

/** A verified user. Every field here is derived from a signed token. */
export interface AuthUser {
  uid: string;
  email: string;
  /**
   * EVERY role this account holds.
   *
   * A person can be a physiotherapist in their own practice and a doctor on a
   * colleague's patient. Version 1 assumed one role each and had to pick a
   * winner; version 2 returns both and lets the user switch.
   */
  roles: Role[];
  /**
   * The role they are currently acting as - the first one they hold, or the
   * one the active_role hint asks for when they genuinely hold it.
   */
  role: Role;
  name: string | null;
  /** Where a physiotherapist lands. Absent for a doctor. */
  defaultWorkspaceId: string | null;
  /** The practice shown under the product name in the sidebar; '' if unknown. */
  workspaceName: string;
  /** The practice's uploaded logo, shown in the sidebar instead of initials; '' if none. */
  workspaceLogoUrl: string;
  /** A physio's specialization, shown under the practice name in the sidebar; '' if unknown. */
  specialization: string;
}

/**
 * Firebase refuses to mint a session cookie from a stale sign-in, so that a
 * leaked ID token cannot be upgraded into a long-lived session later. We
 * enforce the same window ourselves to fail with a clear message.
 */
const MAX_AUTH_AGE_MS = 5 * 60 * 1000;

/**
 * Resolve a verified uid to a role by looking for a record that claims them.
 *
 * Both collections are keyed by the Auth uid, so this is two direct document
 * reads issued together - no queries, no join fields.
 *
 * A doctor outranks a physiotherapist, so /doctors wins if both exist.
 */
async function resolveRoles(
  uid: string
): Promise<{
  roles: Role[];
  defaultWorkspaceId: string | null;
  workspaceName: string;
  workspaceLogoUrl: string;
  specialization: string;
  profileName: string | null;
}> {
  const [doctor, physio] = await Promise.all([
    adminDb.collection('doctors').doc(uid).get(),
    adminDb.collection('physios').doc(uid).get(),
  ]);

  const roles: Role[] = [];
  // Physio first: it is the role that owns a workspace, so it is the more
  // useful landing place for someone who holds both.
  if (physio.exists) roles.push('physio');
  if (doctor.exists) roles.push('doctor');

  // Read from the same two documents, so the sidebar's practice name costs
  // no extra round trip.
  const hospital = doctor.exists ? doctor.get('hospitalID') : undefined;
  const workspaceName = physio.exists
    // Upper-cased here, not just on save, so the sidebar reads as one even
    // for a record saved before that rule existed.
    ? String(physio.get('physio_clinic') ?? '').toUpperCase()
    : hospital !== undefined && hospital !== null && hospital !== ''
      ? `Hospital ${hospital}`
      : '';
  // Only a physio's practice has a logo to show; a doctor's "workspace" is
  // just their hospital name, with nothing uploaded against it.
  const workspaceLogoUrl = physio.exists ? String(physio.get('logo_url') ?? '') : '';
  // Same field the admin's invite form and physiotherapist directory already
  // use (src/lib/physios/invite.ts, src/components/dashboard/views/people.tsx).
  const specialization = physio.exists ? String(physio.get('physio_specialization') ?? '') : '';

  return {
    roles,
    defaultWorkspaceId: physio.exists
      ? (physio.get('default_workspace_id') as string | undefined) ?? null
      : null,
    workspaceName,
    workspaceLogoUrl,
    specialization,
    profileName:
      String((physio.exists && physio.get('physio_name')) || (doctor.exists && doctor.get('doctor_name')) || '') ||
      null,
  };
}

/**
 * Honour the active_role hint, but only when the account really holds it.
 *
 * The cookie is forgeable, so it may narrow a choice the user already has and
 * nothing more.
 */
function activeRole(roles: Role[], hint: string | undefined): Role {
  if (hint && roles.includes(hint as Role)) return hint as Role;
  return roles[0];
}

export class SessionError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'SessionError';
  }
}

/**
 * Verify an ID token from the browser and exchange it for a session cookie.
 *
 * Throws `SessionError` when the token is bad, stale, or belongs to a user
 * with no role claim - an account that exists but has not been provisioned
 * cannot be allowed to wander into a dashboard.
 */
export async function createSession(idToken: string): Promise<AuthUser> {
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken, true);
  } catch (error) {
    // The user gets a generic message - they cannot act on the detail, and it
    // should not hint at why a token was rejected. The operator can: a wrong
    // project id, a clock skew or a revoked token all look identical from the
    // outside, so log what actually happened.
    const code = (error as { code?: string })?.code ?? 'unknown';
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`[auth/session] verifyIdToken rejected the token (${code}): ${detail}`);

    throw new SessionError('Your sign-in could not be verified. Please try again.', 401);
  }

  if (Date.now() - decoded.auth_time * 1000 > MAX_AUTH_AGE_MS) {
    throw new SessionError('Your sign-in has expired. Please sign in again.', 401);
  }

  const { roles, defaultWorkspaceId, workspaceName, workspaceLogoUrl, specialization, profileName } =
    await resolveRoles(decoded.uid);
  if (!roles.length) {
    throw new SessionError(
      'This account is not registered as a physiotherapist or admin. ' +
        'Everyone joins through an invitation - there is no self sign-up.',
      403
    );
  }
  const role = roles[0];

  const expiresIn = SESSION_MAX_AGE_SECONDS * 1000;
  const sessionCookie = await adminAuth.createSessionCookie(idToken, { expiresIn });

  const store = await cookies();
  const secure = process.env.NODE_ENV === 'production';

  store.set(SESSION_COOKIE, sessionCookie, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  // Readable by the proxy for optimistic routing. Not httpOnly on purpose;
  // it carries no authority, so exposing it costs nothing.
  store.set(ROLE_COOKIE, role, {
    httpOnly: false,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  return {
    uid: decoded.uid,
    email: decoded.email ?? '',
    roles,
    role,
    name: profileName ?? decoded.name ?? null,
    defaultWorkspaceId,
    workspaceName,
    workspaceLogoUrl,
    specialization,
  };
}

/**
 * The session cookie's claims, with the signature and expiry checked locally
 * against Google's cached keys - no network trip. Shared per request.
 *
 * This proves who the cookie was issued to, NOT that the session is still
 * live: revocation and roles are only settled by `getCurrentUser()`.
 */
const decodeSession = cache(async () => {
  const store = await cookies();
  const sessionCookie = store.get(SESSION_COOKIE)?.value;
  if (!sessionCookie) return null;
  try {
    return await adminAuth.verifySessionCookie(sessionCookie);
  } catch {
    return null;
  }
});

/**
 * The signed-in uid, known before the network checks finish.
 *
 * Only for STARTING a page's reads early (see `requireRoleAnd` in
 * src/lib/data/scope.ts); nothing may be shown until `getCurrentUser()` or
 * `requireRole()` has confirmed the session is still live.
 */
export async function getSessionUid(): Promise<string | null> {
  return (await decodeSession())?.uid ?? null;
}

/**
 * Resolve the current request's user, or null when signed out.
 *
 * The revocation check costs a lookup against Firebase on every call, which
 * we accept: this app handles clinical records, and it is what makes signing
 * out on one device actually end the session on the others.
 *
 * It is the same check `verifySessionCookie(cookie, true)` makes - a disabled
 * account, or a sign-in older than `tokensValidAfterTime`, is rejected - done
 * here by hand so it runs alongside the role lookup instead of before it. The
 * signature is still verified first, so neither lookup ever runs on a uid the
 * cookie merely claims.
 *
 * `cache()` dedupes it per request, so the layout, `requireRole()` and
 * `getScope()` share one verification instead of repeating it each.
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const store = await cookies();
  // Signature and expiry only - checked locally against Google's cached keys.
  const decoded = await decodeSession();
  if (!decoded) return null;

  try {

    // Roles are resolved per request, so removing someone's record ends their
    // access at once rather than when their session happens to expire.
    const [account, { roles, defaultWorkspaceId, workspaceName, workspaceLogoUrl, specialization, profileName }] =
      await Promise.all([
      adminAuth.getUser(decoded.uid),
      resolveRoles(decoded.uid),
    ]);

    if (account.disabled) return null;
    if (
      account.tokensValidAfterTime &&
      decoded.auth_time * 1000 < new Date(account.tokensValidAfterTime).getTime()
    ) {
      return null;
    }

    if (!roles.length) return null;

    const hint = store.get(ROLE_COOKIE)?.value;

    return {
      uid: decoded.uid,
      email: decoded.email ?? '',
      roles,
      role: activeRole(roles, hint),
      name: profileName ?? decoded.name ?? null,
      defaultWorkspaceId,
      workspaceName,
      workspaceLogoUrl,
      specialization,
    };
  } catch {
    // Expired, revoked, or tampered with. All mean the same thing here.
    return null;
  }
});

/**
 * Assert a signed-in user, optionally in one of `allowedRoles`.
 * Use at the top of any server component or handler that touches real data.
 */
export async function requireUser(allowedRoles?: Role[]): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) throw new SessionError('Not signed in.', 401);

  if (allowedRoles && !allowedRoles.some((r) => user.roles.includes(r))) {
    throw new SessionError('You do not have access to this resource.', 403);
  }

  return user;
}

/**
 * End the session everywhere.
 *
 * Revoking refresh tokens is what stops an attacker who copied the session
 * cookie from continuing to use it - clearing the cookie alone only affects
 * this browser.
 */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const sessionCookie = store.get(SESSION_COOKIE)?.value;

  if (sessionCookie) {
    try {
      const decoded = await adminAuth.verifySessionCookie(sessionCookie, false);
      await adminAuth.revokeRefreshTokens(decoded.sub);
    } catch {
      // Already invalid; clearing the cookies below is all that is left to do.
    }
  }

  store.delete(SESSION_COOKIE);
  store.delete(ROLE_COOKIE);
}
