/**
 * Patient Detail Page
 *
 * One patient: an overview of their week, their program (the week planner,
 * for their physiotherapist), their sessions with the motion replay and their
 * latest message. A physiotherapist may open only their own
 * caseload; anyone else is sent back to the patient list.
 */

import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/data/scope';
import { adminDb } from '@/lib/firebase/admin';
import { getPatient } from '@/lib/patients/registry';
import { patientPhotoUrl } from '@/lib/patients/photo';
import { getPhysioCaseload } from '@/lib/data/overview';
import { canReviewPatient, listSessionRecords, sessionDay, type SessionRecord } from '@/lib/sessions/records';
import { conditionTags, sessionOwners } from '@/lib/rehab/conditionOwners';
import { recentPrograms } from '@/lib/rehab/programs';
import { weeklyProgress } from '@/lib/rehab/weeklyProgress';
import { exerciseProgress } from '@/lib/rehab/exerciseProgress';
import { shareProgressWithPatientAction } from './share-progress-action';
import { loadPatientWeeklyProgressAction } from './progress-action';
import { readMeasure } from '@/lib/rehab/prescription';
import { listWorkouts } from '@/lib/rehab/workouts';
import { listTemplates } from '@/lib/rehab/templates';
import { getNextAppointment } from '@/lib/appointments/queries';
import { getIntakeConditions, getPatientConditions } from '@/lib/assessments/patientIntake';
import { assignProgramAction, loadWeekAction } from '@/app/dashboard/workout-actions';
import { RehabProgramView } from '@/components/dashboard/views/rehabProgram';
import { patientsNeedingAssessment } from '@/lib/assessments/firstAssessment';
import { syncPhysioMessages } from '@/lib/messaging/mirror';
import {
  PatientDetailView,
  type DetailMessage,
  type DetailProgramDay,
} from '@/components/patients/PatientDetailView';

const PATIENTS_HREF = '/dashboard/physio/patients';

/** The last message in this physio's conversation with the patient, if any. */
async function latestMessage(physioUid: string, patientUid: string): Promise<DetailMessage | null> {
  const snap = await adminDb
    .collection('users')
    .doc(physioUid)
    .collection('channels')
    .where('other_participant_uid', '==', patientUid)
    .limit(1)
    .get();
  const channel = snap.docs[0]?.data();
  if (!channel?.last_message) return null;
  const at = channel.last_message_at?.toDate?.() as Date | undefined;
  return {
    text: String(channel.last_message),
    sender: String(channel.last_message_sender ?? ''),
    at: at ? at.toISOString() : null,
  };
}

export default async function PatientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ patientId: string }>;
  /**
   * `session` (and its `exercise`) opens that session's replay, as the General Assessment results link it;
   * `take` (a `rehab_log` key, e.g. `3_2`) opens that set, and `panel=progress` the exercise's Progress tab,
   * as the Patients list's summary links them.
   */
  searchParams: Promise<{ session?: string; exercise?: string; take?: string; panel?: string }>;
}) {
  const user = await requireRole('doctor', 'physio');
  const { patientId } = await params;
  const { session: openSessionId, exercise: openExerciseId, take: openTake, panel: openPanel } = await searchParams;

  const [patient, allowed] = await Promise.all([getPatient(patientId), canReviewPatient(user, patientId)]);
  if (!patient || !allowed) redirect(PATIENTS_HREF);

  const isPhysio = user.role === 'physio';
  // The caseload the patient sits on: this physio's, or for a doctor, the assigned physio's.
  const physioUid = isPhysio ? user.uid : patient.physioUid;
  const soft = <T,>(label: string, fallback: T) => (error: unknown) => {
    console.error(`[patient-detail] could not load ${label} for ${patientId}`, error);
    return fallback;
  };

  const [records, caseload, next, programs, message, catalogue, templates, intakeConditions, needsAssessment, photoUrl, progress, exerciseProgressReport, conditions] =
    await Promise.all([
    listSessionRecords(user)
      .then((all) => all.filter((r) => r.patientId === patientId))
      .catch(soft('sessions', [])),
    physioUid ? getPhysioCaseload(physioUid).catch(soft('caseload', [])) : Promise.resolve([]),
    getNextAppointment(patientId).catch(soft('next visit', null)),
    recentPrograms(patientId, 1000).catch(soft('programs', [])),
    // Phone messages first copied into the physio's inbox (lib/messaging/mirror), so the latest is really the latest.
    physioUid
      ? syncPhysioMessages(physioUid)
          .catch(soft('message catch-up', 0))
          .then(() => latestMessage(physioUid, patientId))
          .catch(soft('messages', null))
      : Promise.resolve(null),
    isPhysio ? listWorkouts() : Promise.resolve([]),
    isPhysio ? listTemplates() : Promise.resolve([]),
    getIntakeConditions(patientId).catch(soft('intake conditions', [] as string[])),
    // A newly joined patient gets a program only after their first assessment.
    isPhysio ? patientsNeedingAssessment([patientId]) : Promise.resolve([] as string[]),
    patientPhotoUrl(patientId).catch(soft('photo', '')),
    weeklyProgress(patientId).catch(soft('weekly progress', null)),
    exerciseProgress(patientId).catch(soft('exercise progress', null)),
    getPatientConditions(patientId).catch(soft('conditions', [])),
  ]);
  // The intake forms' conditions first, as on the Patients and Today pages.
  const condition = intakeConditions.length ? intakeConditions.join(', ') : patient.condition;

  const programDays: DetailProgramDay[] = programs
    .filter((p) => p.date)
    .map((p) => ({
      date: p.date,
      exercises: p.exercises.map((e) => {
        const measure = readMeasure(e);
        return {
          name: e.name,
          sets: e.sets,
          reps: measure.useReps ? (e.reps ?? null) : null,
          seconds: measure.useTime ? (e.timeLimit ?? null) : null,
        };
      }),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <PatientDetailView
      patient={{ uid: patient.uid, name: patient.name, email: patient.email, condition, photoUrl }}
      row={caseload.find((r) => r.uid === patientId) ?? null}
      nextVisit={next ? { date: next.date, startTime: next.startTime } : null}
      programDays={programDays}
      records={records}
      conditions={conditionTags(conditions)}
      sessionConditions={sessionOwners(records.map(owned), conditions)}
      initialSession={
        openSessionId
          ? { id: openSessionId, exercise: openExerciseId ?? null, take: openTake ?? null, progress: openPanel === 'progress' }
          : null
      }
      progress={progress}
      exerciseProgress={exerciseProgressReport}
      onShareProgress={shareProgressWithPatientAction.bind(null, patientId)}
      onLoadProgressWeek={loadPatientWeeklyProgressAction.bind(null, patientId)}
      latestMessage={message}
      messagesHref={isPhysio ? `/dashboard/physio/messaging?patient=${encodeURIComponent(patientId)}` : undefined}
      scheduleHref={isPhysio ? '/dashboard/physio/calendar' : undefined}
      backHref={PATIENTS_HREF}
      planner={
        isPhysio ? (
          // Keyed: React's dev check flags a server-made element rendered among
          // a client component's children without one. The patient id also
          // resets the planner's local state when moving to another patient.
          <RehabProgramView
            key={patientId}
            patients={[patient]}
            catalogue={catalogue}
            templates={templates}
            loadWeek={loadWeekAction}
            assign={assignProgramAction}
            initialPatientId={patientId}
            needsAssessment={needsAssessment}
            embedded
          />
        ) : undefined
      }
    />
  );
}

/** What `sessionOwners` reads of a session: the day is the phone's own, from the session id. */
function owned(r: SessionRecord) {
  const day = sessionDay(r.sessionId);
  return {
    id: r.id,
    sessionId: r.sessionId,
    day: day ? `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}` : r.start.slice(0, 10),
    kind: r.kind,
    assessmentId: r.assessmentId,
    inClinic: r.inClinic,
    exerciseIds: r.exercises.map((e) => e.id),
  };
}
