'use server';

/**
 * Reminder join requests: the physio's decision, and the patient's request
 * from the public /join/reminder/{code} page. Each re-checks what it needs,
 * since a server action is reachable on its own.
 */

import { revalidatePath } from 'next/cache';
import { requireReminderPhysio } from '@/lib/physios/access';
import { decideReminderJoin, requestReminderJoin, ReminderJoinError, type JoinOutcome } from '@/lib/phase1/joinCodes';
import { decideJoinAction } from '../onboarding-actions';

export interface ReminderJoinState {
  ok: boolean;
  message: string;
}

export async function decideReminderJoinAction(patientUid: string, accept: boolean): Promise<ReminderJoinState> {
  const user = await requireReminderPhysio();
  try {
    const name = await decideReminderJoin(user.uid, patientUid, accept);
    revalidatePath('/dashboard/physio/reminder', 'layout');
    return { ok: true, message: accept ? `${name} is now in Reminder.` : `Declined ${name}.` };
  } catch (error) {
    if (error instanceof ReminderJoinError) return { ok: false, message: error.message };
    console.error('[reminder] could not record that decision', error);
    return { ok: false, message: 'Could not record that decision. Please try again.' };
  }
}

/**
 * Reminder's Join requests page merges two queues that share the same
 * practice code - its own phone-verified one, and the main dashboard's
 * app-based one - so one decision button must reach whichever owns `kind`.
 * A server action passed down as a prop has to be declared here, with `'use
 * server'` already on the file; a plain function wrapping two actions is not
 * itself one, and React refuses to serialise it to the client.
 */
export async function decideReminderOrPracticeJoinAction(
  patientUid: string,
  accept: boolean,
  kind?: string
): Promise<ReminderJoinState> {
  return kind === 'practice' ? decideJoinAction(patientUid, accept) : decideReminderJoinAction(patientUid, accept);
}

/** Public: the patient is not signed in to the dashboard. Their phone-verified ID token identifies them. */
export async function requestReminderJoinAction(
  code: string,
  idToken: string,
  name: string
): Promise<{ ok: true; outcome: JoinOutcome } | { ok: false; message: string }> {
  try {
    const outcome = await requestReminderJoin(String(code), String(idToken), String(name));
    if (outcome === 'requested') revalidatePath('/dashboard/physio/reminder', 'layout');
    return { ok: true, outcome };
  } catch (error) {
    if (error instanceof ReminderJoinError) return { ok: false, message: error.message };
    console.error('[reminder] could not record a join request', error);
    return { ok: false, message: 'Could not send your request. Please try again.' };
  }
}
