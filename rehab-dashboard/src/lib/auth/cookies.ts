/**
 * Smartan Rehab - Auth cookie names
 *
 * Kept in their own module with no imports so that both the server-only
 * session layer and the browser helpers can share them without either one
 * dragging the other into the wrong bundle.
 *
 * Two cookies, two very different trust levels:
 *
 *   smartan_session  httpOnly, signed by Firebase. The real security boundary.
 *                    Only `session.ts` reads it, and only after verifying it.
 *
 *   user_role        readable by JS, forgeable by the user. A hint so
 *                    `src/proxy.ts` can redirect without a network round trip.
 *                    Never trust it for anything but navigation - a forged
 *                    value gets you a redirect, not data.
 */

// Defined once in src/shared, which imports nothing and is safe on both sides.
// Re-exported here so existing imports keep working.
export { SESSION_COOKIE, ACTIVE_ROLE_COOKIE as ROLE_COOKIE } from '@/shared/roles';

/** 8 hours - matches the clinic-shift session length the portal used. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;
