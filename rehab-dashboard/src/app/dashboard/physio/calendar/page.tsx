import { requireRoleAnd } from '@/lib/data/scope';
import {
  getAppointments,
  getAssessmentFormStatuses,
  getNextAppointment,
} from '@/lib/appointments/queries';
import { patientAppointments } from '@/lib/appointments/paths';
import { physioPatientDocs } from '@/lib/patients/registry';
import { JOIN_STATUS } from '@/shared/status';
import CalendarView from '@/components/dashboard/calendar/CalendarView';
import type { AppointmentType } from '@/lib/appointments/schema';

/**
 * Physio Calendar Page
 * Shows appointments for the current month with week/month/day views
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ schedule?: string; type?: string }>;
}) {
  // Get current month date range
  const { schedule, type } = await searchParams;
  // Only a type the Schedule form actually offers - anything else falls back to its own default.
  const scheduleType: AppointmentType | undefined =
    type === 'review' || type === 'first_assessment' || type === 'general_assessment' ? type : undefined;
  const now = new Date();
  const startDate = formatDate(getMonthStart(now));
  const endDate = formatDate(getMonthEnd(now));

  /*
   * Everything the calendar needs, in ONE round of reads started alongside
   * the sign-in check (see requireRoleAnd). None of these depends on another;
   * they used to run one after the other, a full round trip each.
   */
  // Visits only: patients' home workouts stay on the Programs screens, not
  // in the calendar.
  const [, [appointments, patientDocs]] = await requireRoleAnd(
    'physio',
    (uid) =>
      Promise.all([
        getAppointments({ physioUid: uid }, startDate, endDate),
        // This physiotherapist's caseload, by the same rule as every other screen.
        physioPatientDocs(uid),
      ])
  );

  const patients = patientDocs.map((doc) => {
    const data = doc.data();

    // Find the doctor for this patient
    const doctors = Array.isArray(data.doctors) ? data.doctors : [];
    const doctorRelation = doctors.find((d: any) => d.status === JOIN_STATUS.approved);

    return {
      uid: doc.id,
      name: data.name || data.email || 'Unknown',
      doctorUid: doctorRelation?.doctor_uid || '', // Default empty if no doctor
    };
  });

  /*
   * Where each first assessment's form stands - draft or completed - read in
   * one batch from users/{patientUid}/intake_forms/{appointmentId}. Started
   * here so it overlaps the per-patient lookups below rather than adding a
   * round trip of its own.
   */
  const assessmentStatusPromise = getAssessmentFormStatuses(appointments);

  // Serialize appointments for client component (convert Timestamps to ISO strings)
  const serializedAppointments = appointments.map((appt) => ({
    ...appt,
    createdAt: appt.createdAt.toDate().toISOString(),
    updatedAt: appt.updatedAt.toDate().toISOString(),
    cancelledAt: appt.cancelledAt ? appt.cancelledAt.toDate().toISOString() : null,
  }));

  // Find patients without upcoming appointments. Each patient's next and last
  // visit are asked for together - one round trip, not two in a row.
  const patientsWithoutNextVisit = await Promise.all(
    patients.map(async (patient: any) => {
      const [nextAppointment, lastAppointmentSnapshot] = await Promise.all([
        getNextAppointment(patient.uid),
        // Get last completed appointment - from the patient's own appointments
        patientAppointments(patient.uid)
          .where('status', '==', 'completed')
          .orderBy('date', 'desc')
          .orderBy('startTime', 'desc')
          .limit(1)
          .get(),
      ]);

      if (nextAppointment) {
        return null; // Has upcoming appointment
      }

      const lastVisit = lastAppointmentSnapshot.empty
        ? null
        : lastAppointmentSnapshot.docs[0].data().date;

      return {
        uid: patient.uid,
        name: patient.name,
        lastVisit,
      };
    })
  ).then((results) => results.filter((p): p is NonNullable<typeof p> => p !== null));

  const assessmentStatus = await assessmentStatusPromise;
  const withStatus = serializedAppointments.map((appt) =>
    appt.type === 'first_assessment' || appt.type === 'general_assessment'
      ? { ...appt, assessmentStatus: assessmentStatus.get(appt.id) ?? null }
      : appt
  );

  return (
    <CalendarView
      initialAppointments={withStatus}
      patients={patients}
      patientsWithoutNextVisit={patientsWithoutNextVisit}
      // `?schedule=` (the planner's "Create first assessment", the patient
      // list's "Review") opens Schedule appointment for that patient - only
      // one on this caseload. `?type=` picks which kind it opens to.
      scheduleFor={patients.some((p) => p.uid === schedule) ? schedule : undefined}
      scheduleType={scheduleType}
    />
  );
}

// Helper functions

function getMonthStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function getMonthEnd(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
