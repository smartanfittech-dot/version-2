'use server';

/**
 * Adding a patient to Reminder by phone number, as the full dashboard's Add
 * patient does - the same `users/{uid}` write, with Reminder access on the
 * link instead of (or alongside) full. Access is re-checked, since a server
 * action is reachable on its own.
 */

import { revalidatePath } from 'next/cache';
import { requireReminderPhysio } from '@/lib/physios/access';
import { AddPatientError, type NewPatientDetails, type VerifiedPatient } from '@/lib/patients/physioAddPatient';
import { addReminderPatientByPhone, lookupReminderPatientByPhone } from '@/lib/phase1/patients';
import type { AddPatientResult } from '@/app/dashboard/physio/patients/new/actions';

function failure(error: unknown, what: string): { ok: false; message: string } {
  if (error instanceof AddPatientError) return { ok: false, message: error.message };
  console.error(`[reminder-add-patient] ${what}`, error);
  return { ok: false, message: 'Something went wrong. Please try again.' };
}

export async function reminderVerifiedPatientAction(idToken: string): Promise<AddPatientResult<VerifiedPatient>> {
  const user = await requireReminderPhysio();
  try {
    return { ok: true, data: await lookupReminderPatientByPhone(user.uid, idToken) };
  } catch (error) {
    return failure(error, 'could not read the verified number');
  }
}

export async function reminderAddPatientAction(
  idToken: string,
  details: NewPatientDetails
): Promise<AddPatientResult<{ uid: string }>> {
  const user = await requireReminderPhysio();
  try {
    const uid = await addReminderPatientByPhone(user.uid, idToken, details);
    revalidatePath('/dashboard/physio/reminder', 'layout');
    // A physio with both apps may have just been linked onto the full
    // caseload too (see addReminderPatientByPhone) - refresh that list.
    revalidatePath('/dashboard/physio/patients', 'layout');
    return { ok: true, data: { uid } };
  } catch (error) {
    return failure(error, 'could not add the patient');
  }
}
