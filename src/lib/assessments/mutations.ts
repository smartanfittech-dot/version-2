/**
 * Assessment Mutations
 * Create and update patient assessment forms
 */

import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { ASSESSMENTS } from '@/shared/collections';
import { Timestamp } from 'firebase-admin/firestore';
import type { PatientAssessment, AssessmentDraft } from './schema';

export class AssessmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AssessmentError';
  }
}

/**
 * Create a new patient assessment
 *
 * @param createdBy - UID of the physio creating the assessment
 * @param draft - Assessment draft data
 * @returns Created assessment ID
 */
export async function createAssessment(
  createdBy: string,
  draft: AssessmentDraft
): Promise<string> {
  // Validate required fields
  if (!draft.patientUid) throw new AssessmentError('Patient UID is required.');
  if (!draft.appointmentId) throw new AssessmentError('Appointment ID is required.');
  if (!draft.assessmentDate) throw new AssessmentError('Assessment date is required.');

  // Check if assessment already exists for this appointment
  const existing = await adminDb
    .collection(ASSESSMENTS)
    .where('appointmentId', '==', draft.appointmentId)
    .limit(1)
    .get();

  if (!existing.empty) {
    throw new AssessmentError('Assessment already exists for this appointment.');
  }

  const ref = adminDb.collection(ASSESSMENTS).doc();
  const now = Timestamp.now();

  const assessment: Omit<PatientAssessment, 'id'> = {
    patientUid: draft.patientUid,
    appointmentId: draft.appointmentId,
    assessmentDate: draft.assessmentDate,
    patientInfo: draft.patientInfo as any,
    medicalHistory: draft.medicalHistory as any,
    painAssessment: draft.painAssessment as any,
    painDiagram: draft.painDiagram || [],
    physicalExam: draft.physicalExam as any,
    treatmentPlan: draft.treatmentPlan as any,
    workoutPlan: draft.workoutPlan as any,
    createdBy,
    createdAt: now,
    updatedAt: now,
    status: 'draft',
  };

  await ref.set(assessment);

  return ref.id;
}

/**
 * Update an existing assessment
 *
 * @param assessmentId - Assessment document ID
 * @param updatedBy - UID of the physio updating the assessment
 * @param updates - Partial assessment data to update
 */
export async function updateAssessment(
  assessmentId: string,
  updatedBy: string,
  updates: Partial<AssessmentDraft> & { status?: 'draft' | 'completed' }
): Promise<void> {
  const ref = adminDb.collection(ASSESSMENTS).doc(assessmentId);
  const doc = await ref.get();

  if (!doc.exists) {
    throw new AssessmentError('Assessment not found.');
  }

  const updateData: any = {
    ...updates,
    updatedAt: Timestamp.now(),
  };

  await ref.update(updateData);
}

/**
 * Mark assessment as completed
 *
 * @param assessmentId - Assessment document ID
 */
export async function completeAssessment(assessmentId: string): Promise<void> {
  const ref = adminDb.collection(ASSESSMENTS).doc(assessmentId);
  const doc = await ref.get();

  if (!doc.exists) {
    throw new AssessmentError('Assessment not found.');
  }

  await ref.update({
    status: 'completed',
    updatedAt: Timestamp.now(),
  });
}

/**
 * Delete an assessment (soft delete by marking as deleted)
 *
 * @param assessmentId - Assessment document ID
 */
export async function deleteAssessment(assessmentId: string): Promise<void> {
  const ref = adminDb.collection(ASSESSMENTS).doc(assessmentId);

  // For now, just delete the document
  // In production, you might want to soft-delete instead
  await ref.delete();
}
