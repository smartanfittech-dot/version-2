'use server';

/**
 * Server actions for the doctor's patient list.
 *
 * Patients live in /users, written by the patient app; the dashboard assigns
 * them a physiotherapist; admitting a patient is the physiotherapist's own
 * screen. The role is re-checked in every action because a server action is
 * reachable on its own.
 */

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/data/scope';
import { assignPhysioToPatient, RegistryError } from '@/lib/patients/registry';

export interface ActionState {
  ok: boolean;
  message: string;
}

function toState(error: unknown, fallback: string): ActionState {
  if (error instanceof RegistryError) return { ok: false, message: error.message };
  console.error(`[patients] ${fallback}`, error);
  return { ok: false, message: fallback };
}

export async function assignPatientAction(
  patientUid: string,
  physioUid: string | null
): Promise<ActionState> {
  const user = await requireRole('doctor');

  try {
    const physioName = await assignPhysioToPatient(user.uid, patientUid, physioUid);
    revalidatePath('/dashboard/admin/patients');
    revalidatePath('/dashboard/physio/patients');

    return {
      ok: true,
      message: physioName ? `Assigned to ${physioName}.` : 'Assignment cleared.',
    };
  } catch (error) {
    return toState(error, 'Could not change that assignment. Please try again.');
  }
}
