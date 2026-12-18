/**
 * Whether a patient has had their first assessment, so may be given a program.
 *
 * A patient who has just joined arrives with nothing clinical on record; the
 * first assessment (calendar → Schedule appointment → First assessment, then
 * its form) is where their condition, injured leg and baseline are taken.
 * Prescribing before it would be prescribing blind, so the planner offers to
 * book it instead, and assigning is refused on the server too.
 *
 * Assessed means either:
 *  - a completed assessment form (`users/{uid}/intake_forms`, status
 *    'completed'), or
 *  - a program already assigned - patients who were being treated before this
 *    rule existed must not suddenly be locked out of their own plan.
 *
 * Two single-field queries per patient, limited to one document each.
 */

import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { assignProgramDays, programId, REHAB_PROGRAMS } from '@/lib/rehab/programs';
import { readMeasure } from '@/lib/rehab/prescription';
import type { Day0Exercise } from './schema';

async function assessed(uid: string): Promise<boolean> {
  const [forms, programs] = await Promise.all([
    adminDb.collection('users').doc(uid).collection('intake_forms').where('status', '==', 'completed').limit(1).get(),
    adminDb.collection(REHAB_PROGRAMS).where('patient_id', '==', uid).limit(5).get(),
  ]);
  // A Day 0 baseline is uploaded during the assessment itself, so it is not a
  // sign the assessment is done - only a program assigned some other way is.
  return !forms.empty || programs.docs.some((d) => d.get('source') !== DAY0_SOURCE);
}

/** Marks the rehab_programs day uploaded as a first assessment's Day 0 baseline. */
export const DAY0_SOURCE = 'assessment_day0';

/**
 * Put a Day 0 batch on the patient's programme for `date`, reps or holds as
 * picked, and mark the day as a Day 0. `keep` are exercises other plans
 * prescribe that day, left on it.
 */
export async function putDay0OnProgram(
  physioUid: string,
  patientUid: string,
  date: string,
  exercises: Day0Exercise[],
  keep: ReadonlySet<string>
): Promise<void> {
  const morning = exercises.map((ex) => ({
    exerciseId: ex.exerciseId,
    sets: ex.sets,
    reps: ex.reps,
    ...readMeasure(ex),
    timeLimit: ex.timeLimit ?? null,
    notes: '',
  }));
  await assignProgramDays(physioUid, patientUid, [date], { morning }, keep);
  await adminDb.collection(REHAB_PROGRAMS).doc(programId(patientUid, date)).set({ source: DAY0_SOURCE }, { merge: true });
}

/** Of these patients, the ones still waiting for their first assessment. */
export async function patientsNeedingAssessment(uids: string[]): Promise<string[]> {
  const checks = await Promise.all(
    uids.map(async (uid) => {
      try {
        return (await assessed(uid)) ? null : uid;
      } catch (error) {
        // Unknown is not "unassessed": never lock a planner because a read failed.
        console.error(`[first-assessment] could not check ${uid}`, error);
        return null;
      }
    })
  );
  return checks.filter((uid): uid is string => uid !== null);
}

/** One patient. Throws if the check itself cannot be made; the caller decides what that means. */
export const hasFirstAssessment = (uid: string) => assessed(uid);
