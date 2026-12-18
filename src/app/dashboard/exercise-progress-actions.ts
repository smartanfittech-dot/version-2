'use server';

/**
 * The session viewer's Progress tab: one exercise's sessions for a patient
 * the signed-in clinician may review.
 */

import { getCurrentUser } from '@/lib/auth/session';
import { exerciseSessions } from '@/lib/rehab/exerciseSeries';
import type { ProgressSession } from '@/lib/sessions/progress';
import { canReviewPatient } from '@/lib/sessions/records';

export async function loadExerciseProgressAction(
  patientUid: string,
  exerciseId: string
): Promise<{ sessions: ProgressSession[] } | { error: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: 'Not signed in.' };
  if (!(await canReviewPatient(user, patientUid))) return { error: 'Not your patient.' };
  try {
    return { sessions: await exerciseSessions(patientUid, exerciseId) };
  } catch (error) {
    console.error('[exercise-progress]', patientUid, exerciseId, error);
    return { error: 'Could not load progress.' };
  }
}
