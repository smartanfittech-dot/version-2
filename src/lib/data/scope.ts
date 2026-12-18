/**
 * Smartan Rehab - Request scoping
 *
 * Turns the signed-in user into the scope their pages should read at. A doctor
 * sees every clinic; a physiotherapist sees only the patients assigned to them.
 *
 * This is where the session layer starts doing real work: the scope comes from
 * the verified session cookie, not from the `user_role` cookie the proxy reads,
 * so forging that cookie changes navigation but never widens what loads.
 */

import 'server-only';

import { redirect } from 'next/navigation';
import { getCurrentUser, getSessionUid, type AuthUser } from '@/lib/auth/session';
import { getDashboardPath, type Role } from '@/config/rbac';
import { signInExpiredUrl } from '@/shared/roles';
import { getPhysioIdForUid, type Scope } from './dashboard';

/**
 * Carries the `expired` marker, so the proxy clears the stale cookie rather
 * than bouncing the request straight back here.
 */
const SIGN_IN_URL = signInExpiredUrl();

/**
 * Assert the signed-in user holds one of `allowed`, or send them somewhere
 * they belong.
 *
 * This is the enforcement the proxy cannot provide. `src/proxy.ts` routes on
 * the forgeable `user_role` cookie; this reads the signed session cookie, so a
 * physiotherapist who edits their cookie to reach a doctor route is bounced
 * back here, on the server, before any data is read.
 *
 * It also reads cookies, which is what keeps these pages dynamically rendered
 * rather than prerendered with one user's data baked in at build time.
 */
export async function requireRole(...allowed: Role[]): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect(SIGN_IN_URL);
  if (allowed.length && !allowed.includes(user.role)) redirect(getDashboardPath(user.role));
  return user;
}

/**
 * `requireRole`, with the page's own reads started at the same moment.
 *
 * The uid comes from the cookie's signature, checked locally, so `load` can
 * begin while the network half of the check - revocation and roles - is still
 * in flight. A page used to wait for that check and THEN read its data; now it
 * waits for whichever is slower, which from a distant server is about half the
 * time.
 *
 * Nothing is weakened: if the check fails, `requireRole` redirects before the
 * page renders, and whatever `load` fetched is dropped unseen. A revoked
 * session or removed role still ends access on the very next request.
 */
export async function requireRoleAnd<T>(
  allowed: Role | Role[],
  load: (uid: string) => Promise<T>
): Promise<[AuthUser, T]> {
  const uid = await getSessionUid();
  if (!uid) redirect(SIGN_IN_URL);

  const pending = load(uid);
  // If the check below redirects, nothing awaits `pending`; without this its
  // failure would surface as an unhandled rejection.
  pending.catch(() => {});

  const user = await requireRole(...(Array.isArray(allowed) ? allowed : [allowed]));
  return [user, await pending];
}

/**
 * Scope for the current request.
 *
 * A physiotherapist with no linked physio record gets a scope that matches
 * nothing, rather than silently falling back to the full roster.
 */
export async function getScope(): Promise<Scope> {
  const user = await getCurrentUser();
  if (!user || user.role === 'doctor') return {};

  const physioId = await getPhysioIdForUid(user.uid);
  return { physioId: physioId ?? '__unlinked__' };
}
