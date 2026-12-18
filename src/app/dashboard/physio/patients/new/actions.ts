'use server';

/**
 * Adding a patient by phone number. The role is re-checked here, since a
 * server action is reachable on its own.
 */

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/data/scope';
import {
  AddPatientError,
  addPatientForPhysio,
  lookupVerifiedPatient,
  type NewPatientDetails,
  type VerifiedPatient,
} from '@/lib/patients/physioAddPatient';

export type AddPatientResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; message: string };

function failure(error: unknown, what: string): { ok: false; message: string } {
  if (error instanceof AddPatientError) return { ok: false, message: error.message };
  console.error(`[add-patient] ${what}`, error);
  return { ok: false, message: 'Something went wrong. Please try again.' };
}

export async function verifiedPatientAction(
  idToken: string
): Promise<AddPatientResult<VerifiedPatient>> {
  const user = await requireRole('physio');
  try {
    return { ok: true, data: await lookupVerifiedPatient(user.uid, idToken) };
  } catch (error) {
    return failure(error, 'could not read the verified number');
  }
}

export async function addPatientAction(
  idToken: string,
  details: NewPatientDetails
): Promise<AddPatientResult<{ uid: string }>> {
  const user = await requireRole('physio');
  try {
    const uid = await addPatientForPhysio(user.uid, idToken, details);
    revalidatePath('/dashboard/physio');
    revalidatePath('/dashboard/physio/patients');
    return { ok: true, data: { uid } };
  } catch (error) {
    return failure(error, 'could not add the patient');
  }
}
