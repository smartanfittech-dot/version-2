/**
 * General assessments - about no one condition, so they never go through
 * `intake_forms`. Stored under `users/{uid}/general_assessment/{date}_{physioUid}`
 * - one per physio per day; see `general_assessment_session` in
 * `lib/sessions/records.ts` for their clips.
 *
 * Written by the mobile assessment app's own screen, and also by the
 * dashboard's "General Assessment" quick page (`GeneralAssessmentModal`) -
 * both follow the same id scheme and merge into the same `day0` map, so
 * whichever app a physio used last for a given day is what's kept; neither
 * overwrites fields the other doesn't send (`merge: true`, which Firestore
 * applies recursively to nested maps like `day0`).
 *
 * This has nothing to do with `intake_forms/conditions` - the dashboard's
 * "Edit form" wizard - which is a separate record entirely.
 */

import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { Timestamp } from 'firebase-admin/firestore';
import type { Day0Baseline } from './schema';

export interface GeneralAssessmentRecord {
  id: string;
  appointmentId: string;
  /** YYYY-MM-DD. */
  assessmentDate: string;
  status: 'draft' | 'completed';
  /** ISO; empty string if the document has none. */
  updatedAt: string;
  day0?: Day0Baseline;
}

const ref = (patientUid: string, docId: string) =>
  adminDb.collection('users').doc(patientUid).collection('general_assessment').doc(docId);

/** `{date}_{physioUid}` - the one document a physio's general assessment of a patient on `date` is kept under. */
export const generalAssessmentId = (date: string, physioUid: string) => `${date}_${physioUid}`;

function toRecord(id: string, data: FirebaseFirestore.DocumentData): GeneralAssessmentRecord {
  return {
    id,
    appointmentId: String(data.appointmentId ?? ''),
    assessmentDate: String(data.assessmentDate ?? ''),
    status: data.status === 'completed' ? 'completed' : 'draft',
    updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? '',
    day0: data.day0,
  };
}

/** This patient's general assessments, newest first. */
export async function listGeneralAssessments(patientUid: string): Promise<GeneralAssessmentRecord[]> {
  const snap = await adminDb.collection('users').doc(patientUid).collection('general_assessment').get();
  return snap.docs.map((d) => toRecord(d.id, d.data())).sort((a, b) => b.assessmentDate.localeCompare(a.assessmentDate));
}

/** One physio's general assessment of this patient on `date` - the dashboard's quick page reopens this by id, same as the app does. */
export async function getGeneralAssessment(
  patientUid: string,
  date: string,
  physioUid: string
): Promise<GeneralAssessmentRecord | null> {
  const doc = await ref(patientUid, generalAssessmentId(date, physioUid)).get();
  return doc.exists ? toRecord(doc.id, doc.data()!) : null;
}

/**
 * Save `day0` into the day's general assessment, creating it if this is the
 * first upload today. Only `day0` is touched - `onboardingSessionIds` and
 * `generic`, the assessment app's own recordings, are left exactly as they
 * are by Firestore's recursive merge, since this never sends those keys.
 */
export async function saveGeneralAssessmentDay0(
  patientUid: string,
  appointmentId: string,
  date: string,
  physioUid: string,
  day0: Day0Baseline,
  status: 'draft' | 'completed'
): Promise<void> {
  await ref(patientUid, generalAssessmentId(date, physioUid)).set(
    {
      assessmentDate: date,
      appointmentId,
      physioUid,
      status,
      updatedAt: Timestamp.now(),
      day0,
    },
    { merge: true }
  );
}
