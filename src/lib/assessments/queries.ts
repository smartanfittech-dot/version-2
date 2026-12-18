/**
 * Assessment Queries
 * Read patient assessment data
 */

import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { ASSESSMENTS } from '@/shared/collections';
import type { PatientAssessment } from './schema';

/**
 * Get assessment by appointment ID
 *
 * @param appointmentId - The appointment ID
 * @returns Assessment or null if not found
 */
export async function getAssessmentByAppointment(
  appointmentId: string
): Promise<PatientAssessment | null> {
  const snapshot = await adminDb
    .collection(ASSESSMENTS)
    .where('appointmentId', '==', appointmentId)
    .limit(1)
    .get();

  if (snapshot.empty) return null;

  const doc = snapshot.docs[0];
  return {
    id: doc.id,
    ...doc.data(),
  } as PatientAssessment;
}

/**
 * Get assessment by ID
 *
 * @param assessmentId - The assessment document ID
 * @returns Assessment or null if not found
 */
export async function getAssessment(
  assessmentId: string
): Promise<PatientAssessment | null> {
  const doc = await adminDb.collection(ASSESSMENTS).doc(assessmentId).get();

  if (!doc.exists) return null;

  return {
    id: doc.id,
    ...doc.data(),
  } as PatientAssessment;
}

/**
 * Get all assessments for a patient
 *
 * @param patientUid - The patient's UID
 * @param limit - Maximum number of assessments to return
 * @returns Array of assessments
 */
export async function getPatientAssessments(
  patientUid: string,
  limit = 10
): Promise<PatientAssessment[]> {
  const snapshot = await adminDb
    .collection(ASSESSMENTS)
    .where('patientUid', '==', patientUid)
    .orderBy('assessmentDate', 'desc')
    .limit(limit)
    .get();

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  })) as PatientAssessment[];
}

/**
 * Get all assessments created by a specific physio
 *
 * @param physioUid - The physiotherapist's UID
 * @param limit - Maximum number of assessments to return
 * @returns Array of assessments
 */
export async function getAssessmentsByPhysio(
  physioUid: string,
  limit = 50
): Promise<PatientAssessment[]> {
  const snapshot = await adminDb
    .collection(ASSESSMENTS)
    .where('createdBy', '==', physioUid)
    .orderBy('createdAt', 'desc')
    .limit(limit)
    .get();

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  })) as PatientAssessment[];
}

/**
 * Check if assessment exists for an appointment
 *
 * @param appointmentId - The appointment ID
 * @returns True if assessment exists
 */
export async function assessmentExists(appointmentId: string): Promise<boolean> {
  const snapshot = await adminDb
    .collection(ASSESSMENTS)
    .where('appointmentId', '==', appointmentId)
    .limit(1)
    .get();

  return !snapshot.empty;
}
