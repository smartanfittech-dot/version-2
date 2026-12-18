'use server';

/**
 * The dashboard's "General Assessment" quick page - picking and uploading a
 * few exercises for a patient with no condition behind them, saved into
 * `users/{patientUid}/general_assessment/{date}_{physioUid}`, same as the
 * mobile assessment app's own screen. Entirely separate from "Edit form",
 * which saves into `intake_forms/conditions` - the two never read or write
 * each other's records.
 */

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/data/scope';
import {
  canReviewPatient,
  listOwnSessionRecords,
  painOnGeneralAssessmentDay,
  sessionDay,
  type SessionRecord,
} from '@/lib/sessions/records';
import { putDay0OnProgram } from '@/lib/assessments/firstAssessment';
import { day0Uploaded, resendDay0, type Day0Baseline, type Day0Exercise } from '@/lib/assessments/schema';
import { getPatientIntake, prescribedExercises } from '@/lib/assessments/patientIntake';
import { getGeneralAssessment, saveGeneralAssessmentDay0 } from '@/lib/assessments/generalAssessment';
import { isoDay } from '@/lib/sessions/model';
import type { ActionState } from './actions';

/** Today's general assessment for this physio and patient - empty if this is the first one today. */
export async function loadGeneralAssessmentAction(
  patientUid: string
): Promise<{ ok: boolean; data: { date: string; day0: Day0Baseline; status: 'draft' | 'completed' } | null }> {
  const user = await requireRole('physio');
  try {
    if (!(await canReviewPatient(user, patientUid))) return { ok: false, data: null };
    const date = isoDay(new Date());
    const existing = await getGeneralAssessment(patientUid, date, user.uid);
    return {
      ok: true,
      data: {
        date,
        day0: existing?.day0 ?? { date, exercises: [], uploadedAt: null },
        status: existing?.status ?? 'draft',
      },
    };
  } catch (error) {
    console.error('[general-assessment] load failed', error);
    return { ok: false, data: null };
  }
}

/**
 * Upload `exercises` to the patient's app for `date` and record them on this
 * physio's general assessment for that day. Keeps the other collections'
 * prescribed exercises on the Program, same as the initial-assessment upload
 * does, so a patient already in treatment keeps today's exercises for it too.
 */
export async function uploadGeneralAssessmentDay0Action(
  patientUid: string,
  appointmentId: string,
  date: string,
  exercises: Day0Exercise[]
): Promise<ActionState> {
  const user = await requireRole('physio');
  if (!exercises.length) return { ok: false, message: 'Pick at least one exercise to upload.' };

  try {
    const [intake, existing] = await Promise.all([
      getPatientIntake(patientUid, appointmentId),
      getGeneralAssessment(patientUid, date, user.uid),
    ]);

    await putDay0OnProgram(user.uid, patientUid, date, exercises, prescribedExercises(intake?.conditions ?? []));

    const currentUploaded = day0Uploaded(existing?.day0);
    const day0: Day0Baseline = {
      date,
      exercises,
      uploadedAt: new Date().toISOString(),
      uploaded: resendDay0(currentUploaded, exercises),
    };
    await saveGeneralAssessmentDay0(patientUid, appointmentId, date, user.uid, day0, existing?.status ?? 'draft');

    revalidatePath('/dashboard/physio/patients/[patientId]', 'page');
    return { ok: true, message: `Uploaded ${exercises.length} exercise${exercises.length === 1 ? '' : 's'} for today.` };
  } catch (error) {
    console.error('[general-assessment] upload failed', error);
    return { ok: false, message: error instanceof Error ? error.message : 'Could not upload the exercises.' };
  }
}

/**
 * What the patient recorded for the general assessment on `date` (YYYY-MM-DD):
 * that day's `general_assessment_session` takes, newest first.
 */
export async function generalAssessmentPerformanceAction(
  patientUid: string,
  date: string
): Promise<{ ok: boolean; records: SessionRecord[]; message?: string }> {
  const user = await requireRole('physio');
  try {
    if (!(await canReviewPatient(user, patientUid))) return { ok: false, records: [], message: 'Not your patient.' };
    const day = date.replace(/-/g, '');
    const records = (await listOwnSessionRecords(patientUid)).filter(
      (r) => r.kind === 'general' && sessionDay(r.sessionId) === day
    );
    return { ok: true, records };
  } catch (error) {
    console.error('[general-assessment] performance failed', error);
    return { ok: false, records: [], message: 'Could not load the patient’s sessions.' };
  }
}

/** The pain logged for today's general assessment, per exercise. */
export async function generalAssessmentPainAction(
  patientUid: string,
  date: string
): Promise<{ ok: boolean; pain: Record<string, number> }> {
  const user = await requireRole('physio');
  try {
    if (!(await canReviewPatient(user, patientUid))) return { ok: false, pain: {} };
    return { ok: true, pain: await painOnGeneralAssessmentDay(patientUid, date) };
  } catch (error) {
    console.error('[general-assessment] pain failed', error);
    return { ok: false, pain: {} };
  }
}
