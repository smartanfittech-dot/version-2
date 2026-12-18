'use server';

/**
 * Removing patients from the Reminder section. Adding is automatic for the
 * caseload (synced on each page load in page.tsx) - this only covers the
 * explicit phone add flow's companion action, removal.
 */

import { revalidatePath } from 'next/cache';
import { requireReminderPhysio } from '@/lib/physios/access';
import { removeReminderPatient } from '@/lib/phase1/patients';

export interface ReminderPatientState {
  ok: boolean;
  message: string;
}

export async function removeReminderPatientAction(patientUid: string): Promise<ReminderPatientState> {
  const user = await requireReminderPhysio();
  try {
    await removeReminderPatient(user.uid, patientUid);
    revalidatePath('/dashboard/physio/reminder');
    return { ok: true, message: 'Removed from Reminder.' };
  } catch (error) {
    console.error('[reminder] could not remove patient', error);
    return { ok: false, message: 'Could not remove that patient. Please try again.' };
  }
}
