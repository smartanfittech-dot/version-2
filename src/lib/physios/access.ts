/**
 * The app an admin gave a physiotherapist - see src/shared/physioAccess.ts.
 */

import 'server-only';

import { cache } from 'react';
import { redirect } from 'next/navigation';
import { adminDb } from '@/lib/firebase/admin';
import { PHYSIOS } from '@/shared/collections';
import { requireRole } from '@/lib/data/scope';
import { canUseReminder, homeFor, toAccess, type PhysioAccess } from '@/shared/physioAccess';

/** Once per request. A missing record or field is the full dashboard. */
export const getPhysioAccess = cache(async (uid: string): Promise<PhysioAccess> => {
  const doc = await adminDb.collection(PHYSIOS).doc(uid).get();
  return toAccess(doc.get('app_access'));
});

/**
 * One-time welcome for a physio the admin just upgraded from Reminder-only to
 * the full dashboard (see `updatePhysio`'s `full_access_welcome_pending`).
 * Read-and-clear: the first page load after the upgrade gets `true` and the
 * flag is gone, so the banner shows exactly once.
 */
export async function consumeFullAccessWelcome(uid: string): Promise<boolean> {
  const ref = adminDb.collection(PHYSIOS).doc(uid);
  const doc = await ref.get();
  if (!doc.get('full_access_welcome_pending')) return false;
  await ref.update({ full_access_welcome_pending: false });
  return true;
}

/**
 * `requireRole('physio')` for the Reminder pages and actions: a physio the
 * admin gave only the full dashboard is sent back to it.
 */
export async function requireReminderPhysio() {
  const user = await requireRole('physio');
  const access = await getPhysioAccess(user.uid);
  if (!canUseReminder(access)) redirect(homeFor(access));
  return user;
}

/**
 * For the Reminder exercise library and templates, which admins also edit: a
 * doctor, or a physio who has Reminder.
 */
export async function requireReminderEditor() {
  const user = await requireRole('doctor', 'physio');
  if (user.role === 'physio') {
    const access = await getPhysioAccess(user.uid);
    if (!canUseReminder(access)) redirect(homeFor(access));
  }
  return user;
}
