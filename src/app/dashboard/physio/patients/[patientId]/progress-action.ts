'use server';

/**
 * Lets the Progress tab's week switcher load another week for a patient on
 * the physio's caseload, without trusting any week offset computed client-side.
 */

import { requireRole } from '@/lib/data/scope';
import { canReviewPatient } from '@/lib/sessions/records';
import { weeklyProgress, type WeeklyProgressReport } from '@/lib/rehab/weeklyProgress';

export async function loadPatientWeeklyProgressAction(
  patientId: string,
  weekOffset: number
): Promise<WeeklyProgressReport | null> {
  const user = await requireRole('doctor', 'physio');
  if (!(await canReviewPatient(user, patientId))) return null;
  return weeklyProgress(patientId, weekOffset);
}
