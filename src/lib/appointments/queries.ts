import 'server-only';
import { adminDb } from '@/lib/firebase/admin';
import { getLatestIntakeFor } from '@/lib/assessments/patientIntake';
import { generalAssessmentId } from '@/lib/assessments/generalAssessment';
import {
  allAppointments,
  findAppointmentRef,
  patientAppointments,
  patientDocs,
} from './paths';
import type {
  Appointment,
  AppointmentScope,
  AssessmentFormStatus,
  PatientWithoutNextVisit,
} from './schema';

/**
 * Helper: Convert Firestore document to Appointment object
 */
function docToAppointment(doc: FirebaseFirestore.DocumentSnapshot): Appointment {
  const data = doc.data();
  if (!data) throw new Error('Appointment document has no data');

  return {
    id: doc.id,
    ...data,
  } as Appointment;
}

/**
 * Get appointment by ID
 */
export async function getAppointment(id: string): Promise<Appointment | null> {
  const ref = await findAppointmentRef(id);
  if (!ref) return null;
  const doc = await ref.get();
  if (!doc.exists) return null;
  return docToAppointment(doc);
}

/**
 * Fetch appointments for a date range (inclusive).
 * Scoped to doctorUid OR physioUid.
 *
 * @param scope - Either { doctorUid } or { physioUid }
 * @param startDate - YYYY-MM-DD start date (inclusive)
 * @param endDate - YYYY-MM-DD end date (inclusive)
 * @returns Array of appointments sorted by date and time
 */
export async function getAppointments(
  scope: AppointmentScope,
  startDate: string,
  endDate: string
): Promise<Appointment[]> {
  // Across patients: every users/{uid}/appointments, filtered by practitioner.
  let query: FirebaseFirestore.Query = allAppointments()
    .where('date', '>=', startDate)
    .where('date', '<=', endDate);

  // Apply scope filter
  if (scope.physioUid) {
    query = query.where('physioUid', '==', scope.physioUid);
  } else if (scope.doctorUid) {
    query = query.where('doctorUid', '==', scope.doctorUid);
  } else {
    throw new Error('Appointment scope requires either doctorUid or physioUid');
  }

  // Order by date and time
  query = query.orderBy('date', 'asc').orderBy('startTime', 'asc');

  const snapshot = await query.get();
  return patientDocs(snapshot).map(docToAppointment);
}

/**
 * Get patients without a future appointment.
 * Useful for the "Patients without next visit" panel in the calendar.
 *
 * @param doctorUid - Doctor's UID
 * @returns Array of patients missing future appointments
 */
export async function getPatientsWithoutNextVisit(
  doctorUid: string
): Promise<PatientWithoutNextVisit[]> {
  // Get all patients for this doctor
  const patientsSnapshot = await adminDb
    .collection('users')
    .where('doctors', 'array-contains', { doctor_uid: doctorUid, status: 0 })
    .get();

  const today = formatDate(new Date());

  // For each patient, check if they have a future appointment
  const results = await Promise.all(
    patientsSnapshot.docs.map(async (patientDoc) => {
      const futureApptsSnapshot = await patientAppointments(patientDoc.id)
        .where('date', '>=', today)
        .where('status', 'in', ['scheduled', 'confirmed'])
        .limit(1)
        .get();

      if (futureApptsSnapshot.empty) {
        // Find last appointment
        const lastApptSnapshot = await patientAppointments(patientDoc.id)
          .orderBy('date', 'desc')
          .limit(1)
          .get();

        const patientData = patientDoc.data();
        return {
          uid: patientDoc.id,
          name: patientData.name || patientData.email || 'Unknown',
          lastVisit: lastApptSnapshot.empty ? null : lastApptSnapshot.docs[0].data().date,
        };
      }
      return null;
    })
  );

  return results.filter((p): p is PatientWithoutNextVisit => p !== null);
}

/**
 * Get all appointments for a specific patient
 *
 * @param patientUid - Patient's UID
 * @param limit - Maximum number of appointments to return (default: 50)
 * @returns Array of appointments sorted by date (most recent first)
 */
export async function getPatientAppointments(
  patientUid: string,
  limit: number = 50
): Promise<Appointment[]> {
  const snapshot = await patientAppointments(patientUid)
    .orderBy('date', 'desc')
    .orderBy('startTime', 'desc')
    .limit(limit)
    .get();

  return snapshot.docs.map(docToAppointment);
}

/**
 * Get next upcoming appointment for a patient
 *
 * @param patientUid - Patient's UID
 * @returns Next appointment or null if none found
 */
export async function getNextAppointment(patientUid: string): Promise<Appointment | null> {
  const today = formatDate(new Date());

  const snapshot = await patientAppointments(patientUid)
    .where('date', '>=', today)
    .where('status', 'in', ['scheduled', 'confirmed'])
    .orderBy('date', 'asc')
    .orderBy('startTime', 'asc')
    .limit(1)
    .get();

  if (snapshot.empty) return null;
  return docToAppointment(snapshot.docs[0]);
}

/**
 * Get appointments that need reminders.
 * Called by scheduled jobs to send notifications.
 *
 * @param type - Type of reminder to check for
 * @returns Appointments needing this type of reminder
 */
export async function getAppointmentsNeedingReminders(
  type: '24hr' | '2hr' | 'missed'
): Promise<Appointment[]> {
  const now = new Date();
  const today = formatDate(now);

  let query: FirebaseFirestore.Query = allAppointments()
    .where('notifyPatient', '==', true)
    .where(`notificationsSent.${type}`, '==', false);

  if (type === '24hr') {
    // Get appointments for tomorrow
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = formatDate(tomorrow);

    query = query
      .where('date', '==', tomorrowStr)
      .where('status', 'in', ['scheduled', 'confirmed']);
  } else if (type === '2hr' || type === 'missed') {
    // Get appointments for today only
    query = query
      .where('date', '==', today)
      .where('status', 'in', ['scheduled', 'confirmed']);
  }

  const snapshot = await query.get();
  return patientDocs(snapshot).map(docToAppointment);
}

/**
 * Helper: Format Date to YYYY-MM-DD string
 */
function formatDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Whether a visit has a completed general assessment of its own - one filed
 * under `general_assessment` with this `appointmentId`. A general assessment
 * doesn't fill in the intake form (no condition to tie it to), so without this
 * check a visit that was actually done would otherwise show as Missed once its
 * time passed.
 */
async function hasCompletedGeneralAssessment(patientUid: string, appointmentId: string): Promise<boolean> {
  const snap = await adminDb
    .collection('users')
    .doc(patientUid)
    .collection('general_assessment')
    .where('appointmentId', '==', appointmentId)
    .where('status', '==', 'completed')
    .limit(1)
    .get();
  return !snap.empty;
}

/**
 * Where each first or general assessment's form stands - draft or completed.
 *
 * A first assessment reads users/{patientUid}/intake_forms/{appointmentId}; a
 * visit with no form of its own opens the one the patient keeps, so it shows
 * that one's. A visit whose form is still draft (or missing) but which has a
 * completed general assessment of its own counts as completed too, so it is
 * not shown as Missed once it happened.
 *
 * A general assessment reads its own doc directly, users/{patientUid}/
 * general_assessment/{date}_{physioUid} - the same one `GeneralAssessmentModal`
 * saves into - and only counts it if that doc is actually this appointment's
 * (another visit the same day, by the same physio, would share the doc id).
 *
 * Other appointment types have no form and are skipped. Empty if a read fails.
 */
export async function getAssessmentFormStatuses(
  appointments: Array<{ id: string; type: string; patientUid: string; physioUid?: string | null; date?: string }>
): Promise<Map<string, AssessmentFormStatus>> {
  const statuses = new Map<string, AssessmentFormStatus>();
  const firstAssessments = appointments.filter((a) => a.type === 'first_assessment');
  const generalAssessments = appointments.filter((a) => a.type === 'general_assessment' && a.physioUid && a.date);

  try {
    if (firstAssessments.length) {
      const docs = await adminDb.getAll(
        ...firstAssessments.map((a) =>
          adminDb.collection('users').doc(a.patientUid).collection('intake_forms').doc(a.id)
        )
      );
      const withoutForm = firstAssessments.filter((_, i) => !docs[i].exists).map((a) => a.patientUid);
      const kept = await getLatestIntakeFor([...new Set(withoutForm)]);
      docs.forEach((doc, i) => {
        const status = doc.exists ? doc.get('status') : kept.get(firstAssessments[i].patientUid)?.status;
        if (status === 'draft' || status === 'completed') statuses.set(doc.id, status);
      });

      const notYetCompleted = firstAssessments.filter((a) => statuses.get(a.id) !== 'completed');
      const generallyCompleted = await Promise.all(
        notYetCompleted.map((a) => hasCompletedGeneralAssessment(a.patientUid, a.id))
      );
      notYetCompleted.forEach((a, i) => {
        if (generallyCompleted[i]) statuses.set(a.id, 'completed');
      });
    }

    if (generalAssessments.length) {
      const docs = await adminDb.getAll(
        ...generalAssessments.map((a) =>
          adminDb.collection('users').doc(a.patientUid).collection('general_assessment').doc(generalAssessmentId(a.date!, a.physioUid!))
        )
      );
      docs.forEach((doc, i) => {
        if (!doc.exists || doc.get('appointmentId') !== generalAssessments[i].id) return;
        const status = doc.get('status');
        if (status === 'draft' || status === 'completed') statuses.set(generalAssessments[i].id, status);
      });
    }
  } catch (error) {
    console.error('[appointments] could not read assessment statuses', error);
  }
  return statuses;
}
