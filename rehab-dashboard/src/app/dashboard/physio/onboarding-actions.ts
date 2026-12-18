'use server';

/**
 * Accepting or declining a patient who used this physiotherapist's code.
 *
 * Reachable on its own, like any server action, so the role is re-checked here
 * rather than trusted from the page that rendered the buttons.
 */

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/data/scope';
import {
  approvePhysioJoinRequest,
  rejectPhysioJoinRequest,
  PhysioOnboardingError,
} from '@/lib/patients/physioOnboarding';

export interface OnboardingState {
  ok: boolean;
  message: string;
}

export async function decideJoinAction(
  patientUid: string,
  accept: boolean
): Promise<OnboardingState> {
  const user = await requireRole('physio');

  try {
    const name = accept
      ? await approvePhysioJoinRequest(user.uid, patientUid)
      : await rejectPhysioJoinRequest(user.uid, patientUid);

    // The caseload and the waiting list both change.
    revalidatePath('/dashboard/physio');
    revalidatePath('/dashboard/physio/join-requests');
    revalidatePath('/dashboard/physio/patients');

    return {
      ok: true,
      message: accept ? `${name} is now one of your patients.` : `Declined ${name}.`,
    };
  } catch (error) {
    if (error instanceof PhysioOnboardingError) {
      return { ok: false, message: error.message };
    }
    console.error('[onboarding] could not record that decision', error);
    return { ok: false, message: 'Could not record that decision. Please try again.' };
  }
}
