'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/data/scope';
import type { AuthUser } from '@/lib/auth/session';
import {
  createAppointment,
  updateAppointment,
  cancelAppointment,
  confirmAppointment,
  completeAppointment,
  uncompleteAppointment,
} from '@/lib/appointments/mutations';
import type { AppointmentDraft, AppointmentType } from '@/lib/appointments/schema';
import { getAppointment } from '@/lib/appointments/queries';
import {
  closedAgain,
  completedAgain,
  day0Sent,
  day0Uploaded,
  INJURED_JOINTS,
  isRecord,
  reopenedWith,
  resendDay0,
  type ConditionAssessment,
  type Day0Baseline,
  type Day0Exercise,
  type InjuredJoint,
  type InjuredSide,
  type WorkoutPlanExercise,
} from '@/lib/assessments/schema';
import {
  getLatestIntake,
  getPatientIntake,
  prescribedExercises,
  saveAssessmentToIntake,
  type PatientIntakeForm,
} from '@/lib/assessments/patientIntake';
import { adminDb } from '@/lib/firebase/admin';
import { USERS } from '@/shared/collections';
import { putDay0OnProgram } from '@/lib/assessments/firstAssessment';
import { addToProgramDays, assignProgramDays, type SessionRequests } from '@/lib/rehab/programs';
import { readMeasure } from '@/lib/rehab/prescription';
import { frequencyForDays, normaliseSchedule, scheduleDates, type ProgramSchedule } from '@/shared/programSchedule';
import { canReviewPatient, listOwnSessionRecords, painOnDay, sessionDay, type SessionRecord } from '@/lib/sessions/records';
import { isoDay } from '@/lib/sessions/model';

/**
 * Standard action result type
 */
export interface ActionState {
  ok: boolean;
  message: string;
  appointmentId?: string;
  count?: number;
}

/**
 * Schedule a new appointment (single or recurring series).
 * Validates conflicts, creates Firestore documents, sends notifications.
 *
 * @param draft - Appointment draft data
 * @returns Result with success status and message
 */
export async function scheduleAppointmentAction(
  draft: AppointmentDraft
): Promise<ActionState> {
  const user = await requireRole('physio');

  try {
    // Ensure physioUid is set to current user
    const draftWithPhysio: AppointmentDraft = {
      ...draft,
      physioUid: user.uid,
    };

    const result = await createAppointment(user.uid, draftWithPhysio);

    // Revalidate calendar pages
    revalidatePath('/dashboard/physio/calendar');
    revalidatePath('/dashboard/physio');

    return {
      ok: true,
      message:
        result.count === 1
          ? 'Appointment scheduled.'
          : `${result.count} appointments scheduled.`,
      appointmentId: result.firstId,
      count: result.count,
    };
  } catch (error) {
    console.error('[calendar] Schedule failed', error);
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : 'Could not schedule appointment.',
    };
  }
}

/**
 * The appointment, if it is one of this physiotherapist's; otherwise null.
 *
 * Server actions are reachable on their own and appointment ids travel to the
 * browser, so every change re-checks ownership here instead of trusting the
 * id. "Not yours" and "does not exist" read the same, so ids cannot be probed.
 */
async function ownAppointment(appointmentId: string, physioUid: string) {
  const appointment = await getAppointment(appointmentId);
  return appointment && appointment.physioUid === physioUid ? appointment : null;
}

const NOT_FOUND: ActionState = { ok: false, message: 'That appointment no longer exists.' };

export interface AppointmentEdit {
  date: string;
  startTime: string;
  durationMinutes: number;
  type: AppointmentType;
  noteForPatient: string;
}

/**
 * Edit a scheduled appointment's date, time, length, type or note.
 *
 * `updateAppointment` re-checks for clashes and, when the date or time moves,
 * tells the patient it was rescheduled. A moved visit goes back to
 * "scheduled", since the patient has not confirmed the new slot.
 */
export async function updateAppointmentAction(
  appointmentId: string,
  edit: AppointmentEdit
): Promise<ActionState> {
  const user = await requireRole('physio');

  try {
    const current = await ownAppointment(appointmentId, user.uid);
    if (!current) return NOT_FOUND;
    if (current.status === 'cancelled' || current.status === 'completed') {
      return { ok: false, message: `A ${current.status} appointment cannot be edited.` };
    }

    const moved = edit.date !== current.date || edit.startTime !== current.startTime;
    await updateAppointment(appointmentId, user.uid, {
      ...(edit.date !== current.date && { date: edit.date }),
      ...(edit.startTime !== current.startTime && { startTime: edit.startTime }),
      ...(edit.durationMinutes !== current.durationMinutes && { durationMinutes: edit.durationMinutes }),
      type: edit.type,
      noteForPatient: edit.noteForPatient.trim(),
      ...(moved && { status: 'scheduled' as const }),
    });

    revalidatePath('/dashboard/physio/calendar');
    revalidatePath('/dashboard/physio');
    return {
      ok: true,
      message: moved
        ? current.notifyPatient
          ? 'Appointment moved. The patient has been told.'
          : 'Appointment moved.'
        : 'Appointment updated.',
    };
  } catch (error) {
    console.error('[calendar] Update failed', error);
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not update the appointment.',
    };
  }
}

/**
 * Reschedule an existing appointment to a new date/time.
 * Validates conflicts at new time.
 *
 * @param appointmentId - Appointment ID
 * @param newDate - New date (YYYY-MM-DD)
 * @param newStartTime - New start time (HH:MM)
 * @returns Result with success status and message
 */
export async function rescheduleAppointmentAction(
  appointmentId: string,
  newDate: string,
  newStartTime: string
): Promise<ActionState> {
  const user = await requireRole('physio');

  try {
    if (!(await ownAppointment(appointmentId, user.uid))) return NOT_FOUND;
    await updateAppointment(appointmentId, user.uid, {
      date: newDate,
      startTime: newStartTime,
      status: 'scheduled', // Reset to scheduled if was confirmed
    });

    revalidatePath('/dashboard/physio/calendar');
    revalidatePath('/dashboard/physio');

    return { ok: true, message: 'Appointment rescheduled.' };
  } catch (error) {
    console.error('[calendar] Reschedule failed', error);
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not reschedule.',
    };
  }
}

/**
 * Cancel an appointment (marks as cancelled, doesn't delete).
 *
 * @param appointmentId - Appointment ID
 * @param reason - Optional cancellation reason
 * @returns Result with success status and message
 */
export async function cancelAppointmentAction(
  appointmentId: string,
  reason?: string
): Promise<ActionState> {
  const user = await requireRole('physio');

  try {
    if (!(await ownAppointment(appointmentId, user.uid))) return NOT_FOUND;
    await cancelAppointment(appointmentId, user.uid, reason);

    revalidatePath('/dashboard/physio/calendar');
    revalidatePath('/dashboard/physio');

    return { ok: true, message: 'Appointment cancelled.' };
  } catch (error) {
    console.error('[calendar] Cancel failed', error);
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not cancel.',
    };
  }
}

/**
 * Mark appointment as confirmed (patient acknowledged).
 *
 * @param appointmentId - Appointment ID
 * @returns Result with success status and message
 */
export async function confirmAppointmentAction(
  appointmentId: string
): Promise<ActionState> {
  const user = await requireRole('physio');

  try {
    if (!(await ownAppointment(appointmentId, user.uid))) return NOT_FOUND;
    await confirmAppointment(appointmentId);

    revalidatePath('/dashboard/physio/calendar');
    revalidatePath('/dashboard/physio');

    return { ok: true, message: 'Appointment confirmed.' };
  } catch (error) {
    console.error('[calendar] Confirm failed', error);
    return {
      ok: false,
      message: 'Could not confirm appointment.',
    };
  }
}

/**
 * Mark a visit completed - it turns green on the calendar and the Today page.
 *
 * @param appointmentId - Appointment ID
 * @returns Result with success status and message
 */
export async function completeAppointmentAction(appointmentId: string): Promise<ActionState> {
  const user = await requireRole('physio');

  try {
    if (!(await ownAppointment(appointmentId, user.uid))) return NOT_FOUND;
    await completeAppointment(appointmentId);

    revalidatePath('/dashboard/physio/calendar');
    revalidatePath('/dashboard/physio');

    return { ok: true, message: 'Marked as completed.' };
  } catch (error) {
    console.error('[calendar] Complete failed', error);
    return { ok: false, message: 'Could not mark it completed.' };
  }
}

/**
 * Undo a visit marked completed by mistake - back to scheduled.
 *
 * @param appointmentId - Appointment ID
 */
export async function uncompleteAppointmentAction(appointmentId: string): Promise<ActionState> {
  const user = await requireRole('physio');

  try {
    if (!(await ownAppointment(appointmentId, user.uid))) return NOT_FOUND;
    await uncompleteAppointment(appointmentId);

    revalidatePath('/dashboard/physio/calendar');
    revalidatePath('/dashboard/physio');

    return { ok: true, message: 'Completion undone.' };
  } catch (error) {
    console.error('[calendar] Uncomplete failed', error);
    return { ok: false, message: 'Could not undo completion.' };
  }
}

/**
 * Send manual reminder notification to patient.
 *
 * @param appointmentId - Appointment ID
 * @returns Result with success status and message
 */
export async function sendReminderAction(
  appointmentId: string
): Promise<ActionState> {
  const user = await requireRole('physio');

  try {
    if (!(await ownAppointment(appointmentId, user.uid))) return NOT_FOUND;
    // Import the reminder function here to avoid circular dependencies
    const { sendAppointmentReminder } = await import('@/lib/appointments/reminders');

    await sendAppointmentReminder(appointmentId, 'manual');

    return { ok: true, message: 'Reminder sent to patient.' };
  } catch (error) {
    console.error('[calendar] Send reminder failed', error);
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not send reminder.',
    };
  }
}

/** The exercise library, for the assessment pickers. */
export async function getExercisesAction(): Promise<{
  ok: boolean;
  data: Array<{
    exerciseId: string;
    name: string;
    muscle: string;
    position: string;
    image: string;
    condition: string;
  }>;
}> {
  await requireRole('physio');

  try {
    const { listWorkouts } = await import('@/lib/rehab/workouts');
    const exercises = await listWorkouts();
    return { ok: true, data: exercises };
  } catch (error) {
    console.error('[calendar] Get exercises failed', error);
    return { ok: false, data: [] };
  }
}

/** A condition as the initial assessment window types it. */
export interface ConditionFields {
  id: string;
  condition: string;
  injuredSide: InjuredSide | null;
  injuredJoint: InjuredJoint | null;
}

export interface ConditionResult {
  ok: boolean;
  message: string;
  /** The intake form the condition is on - made by this save when the patient had none. */
  formId?: string;
  condition?: ConditionAssessment;
}

const SIDES: readonly InjuredSide[] = ['left', 'right', 'both'];

function fieldsProblem(f: ConditionFields): string | null {
  if (!f.id || !f.condition.trim()) return 'Type the injury before going on.';
  if (!f.injuredSide || !SIDES.includes(f.injuredSide)) return 'Choose Left, Right or Both before going on.';
  if (f.injuredJoint && !INJURED_JOINTS.includes(f.injuredJoint)) return 'Pick one of the listed joints.';
  return null;
}

/** The patient's intake form: the one named, else the one they keep; null when they have none. */
async function intakeOf(patientUid: string, formId: string | null): Promise<PatientIntakeForm | null> {
  const id = formId || (await getLatestIntake(patientUid))?.appointmentId;
  return id ? getPatientIntake(patientUid, id) : null;
}

function revalidateAssessment() {
  revalidatePath('/dashboard/physio');
  revalidatePath('/dashboard/physio/patients');
  revalidatePath('/dashboard/physio/patients/[patientId]', 'page');
  revalidatePath('/dashboard/physio/calendar');
}

/**
 * Save one condition on the patient's intake form, making the form when they
 * have none, and leaving the rest of the form as it is. `patch` is what this
 * save adds - a Day 0, a workout plan; `complete` marks the condition assessed.
 */
async function saveCondition(
  physioUid: string,
  patientUid: string,
  formId: string | null,
  intake: PatientIntakeForm | null,
  fields: ConditionFields,
  patch: Partial<ConditionAssessment>,
  complete: boolean
): Promise<{ formId: string; condition: ConditionAssessment }> {
  const id = intake?.id || formId || adminDb.collection(USERS).doc(patientUid).collection('intake_forms').doc().id;
  const existing = intake?.conditions.find((c) => c.id === fields.id);
  const condition: ConditionAssessment = {
    assessmentDate: isoDay(new Date()),
    status: 'draft',
    painAssessment: {},
    painDiagram: [],
    physicalExam: {},
    treatmentPlan: {},
    ...existing,
    ...fields,
    ...patch,
  };
  const all = await saveAssessmentToIntake(
    physioUid,
    {
      patientUid,
      formId: id,
      patientInfo: intake?.patientInfo ?? {},
      medicalHistory: intake?.medicalHistory ?? {},
      changed: [condition],
      removed: [],
    },
    complete ? condition.id : null
  );
  return { formId: id, condition: all.find((c) => c.id === condition.id) ?? condition };
}

/** The patient's conditions, oldest first - none for a patient never assessed. */
export async function loadConditionsAction(
  patientUid: string,
  formId: string | null
): Promise<{ ok: boolean; formId: string | null; conditions: ConditionAssessment[] }> {
  const user = await requireRole('physio');
  try {
    if (!(await canReviewPatient(user, patientUid))) return { ok: false, formId, conditions: [] };
    const intake = await intakeOf(patientUid, formId);
    return { ok: true, formId: intake?.id ?? formId, conditions: intake?.conditions ?? [] };
  } catch (error) {
    console.error('[assessment] load conditions failed', error);
    return { ok: false, formId, conditions: [] };
  }
}

/** Save a condition without sending anything to the patient. */
export async function saveConditionDraftAction(
  patientUid: string,
  formId: string | null,
  fields: ConditionFields
): Promise<ConditionResult> {
  const user = await requireRole('physio');
  const problem = fieldsProblem(fields);
  if (problem) return { ok: false, message: problem };
  try {
    if (!(await canReviewPatient(user, patientUid))) return { ok: false, message: 'Not your patient.' };
    const intake = await intakeOf(patientUid, formId);
    const saved = await saveCondition(user.uid, patientUid, formId, intake, fields, {}, false);
    revalidateAssessment();
    return { ok: true, message: 'Draft saved.', ...saved };
  } catch (error) {
    console.error('[assessment] save draft failed', error);
    return { ok: false, message: error instanceof Error ? error.message : 'Could not save the condition.' };
  }
}

/**
 * Send a condition's physical exam to the patient's app: the exercises go on
 * today's programme, reps or holds as picked, and become the condition's Day
 * 0. A second Send the same day replaces the first: what was taken off goes. The condition is completed
 * later, by its workout plan.
 *
 * A completed condition is reopened instead, as the assessment app does it:
 * the new exercises are the patient's to film from the app's "Take
 * assessment", and nothing goes on the programme until its plan is Done.
 */
export async function sendConditionAction(
  patientUid: string,
  formId: string | null,
  fields: ConditionFields,
  exercises: Day0Exercise[]
): Promise<ConditionResult> {
  const user = await requireRole('physio');
  const problem = fieldsProblem(fields);
  if (problem) return { ok: false, message: problem };
  try {
    if (!(await canReviewPatient(user, patientUid))) return { ok: false, message: 'Not your patient.' };
    const intake = await intakeOf(patientUid, formId);
    const date = isoDay(new Date());
    const existing = intake?.conditions.find((c) => c.id === fields.id);
    if (existing && isRecord(existing)) return await sendReopened(user.uid, patientUid, formId, intake, fields, existing, exercises);
    if (!exercises.length) return { ok: false, message: 'Pick at least one exercise to send.' };
    const old = existing?.physicalExam.day0;
    const before = old?.date === date ? old : null;
    const day0: Day0Baseline = {
      ...before,
      date,
      exercises,
      uploadedAt: new Date().toISOString(),
      uploaded: resendDay0(day0Uploaded(before), exercises),
    };
    await putDay0OnProgram(user.uid, patientUid, date, exercises, prescribedExercises(intake?.conditions ?? []));
    const saved = await saveCondition(user.uid, patientUid, formId, intake, fields, { physicalExam: { ...existing?.physicalExam, day0 } }, false);
    revalidateAssessment();
    return { ok: true, message: `Sent ${exercises.length} exercise${exercises.length === 1 ? '' : 's'}.`, ...saved };
  } catch (error) {
    console.error('[assessment] send failed', error);
    return { ok: false, message: error instanceof Error ? error.message : 'Could not send the exercises.' };
  }
}

/**
 * A completed or reopened condition's Send: reopened with the exercises it
 * doesn't have yet - or, a reopened one sent with none, completed again as it was.
 */
async function sendReopened(
  physioUid: string,
  patientUid: string,
  formId: string | null,
  intake: PatientIntakeForm | null,
  fields: ConditionFields,
  existing: ConditionAssessment,
  exercises: Day0Exercise[]
): Promise<ConditionResult> {
  const undo = !exercises.length && existing.reopened;
  const patch = undo ? closedAgain(existing) : reopenedWith(existing, exercises, isoDay(new Date()));
  if (!patch) return { ok: false, message: 'This condition has filmed or planned those already. Pick an exercise it doesn’t have.' };
  const saved = await saveCondition(physioUid, patientUid, formId, intake, fields, patch, !!undo);
  revalidateAssessment();
  return { ok: true, message: undo ? 'Completed again, as it was.' : 'Sent to the app to film.', ...saved };
}

/** A plan row from the browser, cut to its fields and limits. */
function planExercise(ex: WorkoutPlanExercise): WorkoutPlanExercise {
  const clamp = (n: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(n)) || lo));
  const { useReps, useTime } = readMeasure(ex);
  return {
    exerciseId: String(ex.exerciseId),
    name: String(ex.name ?? ''),
    muscle: String(ex.muscle ?? ''),
    position: String(ex.position ?? ''),
    image: String(ex.image ?? ''),
    sets: clamp(ex.sets, 1, 10),
    prescribedReps: clamp(ex.prescribedReps, 1, 100),
    useReps,
    useTime,
    timeLimit: useTime ? clamp(ex.timeLimit, 5, 300) : null,
    notes: String(ex.notes ?? '').slice(0, 200),
  };
}

/** The plan's rows in each session of the schedule. */
function planSessions(schedule: ProgramSchedule, exercises: WorkoutPlanExercise[]): SessionRequests {
  const rows = exercises.map(({ exerciseId, sets, prescribedReps, useReps, useTime, timeLimit, notes }) => ({
    exerciseId, sets, reps: prescribedReps, useReps, useTime, timeLimit, notes,
  }));
  return Object.fromEntries((schedule.slots ?? ['morning']).map((slot) => [slot, rows]));
}

/**
 * A sent condition's workout plan: its exercises go on the patient's Program
 * in each session chosen, every day of the schedule, and the condition is
 * completed. A completed plan is not changed here: exercises join it by
 * reopening the condition, and a reopened one is completed by `completeReopened`.
 */
export async function savePlanAction(
  patientUid: string,
  formId: string | null,
  fields: ConditionFields,
  picked: WorkoutPlanExercise[],
  schedule: ProgramSchedule
): Promise<ConditionResult & { days?: number }> {
  const user = await requireRole('physio');
  const valid = normaliseSchedule(schedule);
  const problem =
    fieldsProblem(fields) ?? (picked.length ? null : 'Add at least one exercise to the plan.') ?? (valid ? null : 'Choose at least one day of the week.');
  if (problem || !valid) return { ok: false, message: problem ?? '' };
  try {
    if (!(await canReviewPatient(user, patientUid))) return { ok: false, message: 'Not your patient.' };
    const intake = await intakeOf(patientUid, formId);
    const existing = intake?.conditions.find((c) => c.id === fields.id);
    if (!existing || !day0Sent(existing).length) return { ok: false, message: 'Send the physical exam before making the plan.' };
    if (existing.reopened) return await completeReopened(user.uid, patientUid, formId, intake, fields, existing, picked);
    if (existing.status === 'completed') return { ok: false, message: 'This plan is on the Program. Add exercises through the physical exam.' };
    const exercises = picked.map(planExercise);
    const keep = prescribedExercises(intake?.conditions ?? [], fields.id);
    const days = await assignProgramDays(user.uid, patientUid, scheduleDates(valid), planSessions(valid, exercises), keep);
    const workoutPlan = { exercises, schedule: valid, frequency: frequencyForDays(valid.days), duration: `${valid.weeks} week${valid.weeks === 1 ? '' : 's'}`, notes: '' };
    const saved = await saveCondition(user.uid, patientUid, formId, intake, fields, { workoutPlan }, true);
    revalidateAssessment();
    return { ok: true, message: `Plan added to ${days} program day${days === 1 ? '' : 's'}.`, days, ...saved };
  } catch (error) {
    console.error('[assessment] save plan failed', error);
    return { ok: false, message: error instanceof Error ? error.message : 'Could not save the plan.' };
  }
}

/**
 * A reopened condition's Done, as the assessment app completes one: the rows
 * on the Program before it was reopened stay as they are, and only the new
 * ones go on it, beside what each day has, from tomorrow to the schedule's
 * last day. Its schedule is kept.
 */
async function completeReopened(
  physioUid: string,
  patientUid: string,
  formId: string | null,
  intake: PatientIntakeForm | null,
  fields: ConditionFields,
  existing: ConditionAssessment,
  picked: WorkoutPlanExercise[]
): Promise<ConditionResult & { days?: number }> {
  const planned = new Set(existing.reopened?.planned);
  const sent = new Set(day0Sent(existing).map((e) => e.exerciseId));
  const today = isoDay(new Date());
  const added = picked.filter((p) => !planned.has(p.exerciseId)).map((p) => ({ ...planExercise(p), addedOn: today }));
  const unsent = added.find((e) => !sent.has(e.exerciseId));
  if (unsent) return { ok: false, message: `Send ${unsent.name} to the app from the physical exam first.` };
  const schedule = normaliseSchedule(existing.workoutPlan?.schedule);
  const dates = schedule ? scheduleDates(schedule).filter((d) => d > today) : [];
  if (added.length && (!schedule || !dates.length)) {
    return { ok: false, message: `No day of ${fields.condition.trim()}’s program is left for the new exercises. Take them off the plan to complete it.` };
  }
  const days = schedule && added.length ? await addToProgramDays(physioUid, patientUid, dates, planSessions(schedule, added)) : 0;
  const kept = (existing.workoutPlan?.exercises ?? []).filter((e) => planned.has(e.exerciseId));
  const saved = await saveCondition(physioUid, patientUid, formId, intake, fields, completedAgain(existing, [...kept, ...added]), true);
  revalidateAssessment();
  return { ok: true, message: `Added to ${days} program day${days === 1 ? '' : 's'}.`, days, ...saved };
}

/** The patient's own sessions on each of `dates` (YYYY-MM-DD) - general assessments are kept apart. */
async function recordsOnDays(user: AuthUser, patientUid: string, dates: string[]): Promise<Record<string, SessionRecord[]> | null> {
  if (!(await canReviewPatient(user, patientUid))) return null;
  const records = (await listOwnSessionRecords(patientUid)).filter((r) => r.kind !== 'general');
  return Object.fromEntries(dates.map((d) => [d, records.filter((r) => sessionDay(r.sessionId) === d.replace(/-/g, ''))]));
}

/**
 * What the patient has recorded in the app on `date` - a condition's Day 0
 * sessions. Readings come from the motion clips in the browser, as the
 * Sessions tab does, so only the records are returned here.
 */
export async function day0PerformanceAction(
  patientUid: string,
  date: string
): Promise<{ ok: boolean; records: SessionRecord[]; message?: string }> {
  const r = await day0RecordsAction(patientUid, [date]);
  return { ok: r.ok, records: r.byDate[date] ?? [], ...(r.ok ? {} : { message: 'Could not load the patient’s sessions.' }) };
}

/** `day0PerformanceAction` for several days in one call - the conditions page asks for each condition's Day 0. */
export async function day0RecordsAction(
  patientUid: string,
  dates: string[]
): Promise<{ ok: boolean; byDate: Record<string, SessionRecord[]> }> {
  const user = await requireRole('physio');
  try {
    const byDate = await recordsOnDays(user, patientUid, dates);
    return byDate ? { ok: true, byDate } : { ok: false, byDate: {} };
  } catch (error) {
    console.error('[assessment] Day 0 records failed', error);
    return { ok: false, byDate: {} };
  }
}

/** The pain out of 10 the patient logged in the app for each exercise on `date`. */
export async function day0PainAction(
  patientUid: string,
  date: string
): Promise<{ ok: boolean; pain: Record<string, number> }> {
  const user = await requireRole('physio');
  try {
    if (!(await canReviewPatient(user, patientUid))) return { ok: false, pain: {} };
    return { ok: true, pain: await painOnDay(patientUid, date) };
  } catch (error) {
    console.error('[calendar] Day 0 pain failed', error);
    return { ok: false, pain: {} };
  }
}
