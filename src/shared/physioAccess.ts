/**
 * Which app an admin gives a physiotherapist.
 *
 *   full      the main dashboard (Care, ...)
 *   reminder  only the Reminder app (phase1_* program data)
 *   both      the main dashboard plus Reminder, with a way between them -
 *             no longer offered in the admin picker (see
 *             `SELECTABLE_PHYSIO_ACCESS`), but still a valid, recognised
 *             value for any physio who already has it
 *
 * Patients join with the one practice code (SMA-REHAB-nnn) whichever access
 * the physio has - it never changes with `app_access`. What changes is the
 * access a newly-approved patient receives (see `src/lib/phase1/patients.ts`
 * and `src/shared/physioMembership.ts`'s `full` | `reminder` | `both` link
 * access), not the code itself.
 *
 * Stored as `app_access` on physios/{uid} and on physio_invitations/{id},
 * where it is copied from at accept time. A physio with no value predates the
 * setting and keeps the full dashboard.
 *
 * Pure, so the server pages, the actions and the sidebar all agree.
 */

export const PHYSIO_ACCESS = ['full', 'reminder', 'both'] as const;
export type PhysioAccess = (typeof PHYSIO_ACCESS)[number];

/**
 * What the admin's "App access" picker offers. 'both' is no longer a choice
 * there - a physio gets just one app - but it stays a valid, recognised
 * value above (`PHYSIO_ACCESS`, `toAccess`) for whoever already has it.
 */
export const SELECTABLE_PHYSIO_ACCESS = ['full', 'reminder'] as const;

export const DEFAULT_ACCESS: PhysioAccess = 'full';

export const ACCESS_LABELS: Record<PhysioAccess, string> = {
  full: 'Full access',
  reminder: 'Reminder',
  both: 'Full access + Reminder',
};

export const ACCESS_HINTS: Record<PhysioAccess, string> = {
  full: 'The main dashboard. Patients join with the practice code (SMA-REHAB).',
  reminder: 'Only the Reminder app. Patients join with the same practice code (SMA-REHAB).',
  both: 'Both apps, with a switch between them.',
};

export function toAccess(value: unknown): PhysioAccess {
  return PHYSIO_ACCESS.includes(value as PhysioAccess) ? (value as PhysioAccess) : DEFAULT_ACCESS;
}

export const REMINDER_ROOT = '/dashboard/physio/reminder';

export const isReminderPath = (pathname: string | null | undefined) =>
  !!pathname && (pathname === REMINDER_ROOT || pathname.startsWith(`${REMINDER_ROOT}/`));

/**
 * Pages every physio keeps, whichever app they have. Join requests belong
 * here too: a patient joins with the one practice code regardless of the
 * physio's access, so a Reminder-only physio still gets these requests (and
 * their bell notification links straight here) and must be able to decide them.
 */
const SHARED = ['/dashboard/physio/settings', '/dashboard/physio/support', '/dashboard/physio/join-requests'];

export const canUseReminder = (access: PhysioAccess) => access !== 'full';
export const canUseFull = (access: PhysioAccess) => access !== 'reminder';

/** Whether a physio with `access` may open `pathname`. */
export function physioMayOpen(access: PhysioAccess, pathname: string): boolean {
  if (SHARED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return true;
  return isReminderPath(pathname) ? canUseReminder(access) : canUseFull(access);
}

/** Where a physio with `access` belongs when they open somewhere they may not. */
export const homeFor = (access: PhysioAccess) => (access === 'reminder' ? REMINDER_ROOT : '/dashboard/physio');
