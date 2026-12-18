'use server';

/**
 * Server actions for assigning exercises to one patient.
 *
 * Every write goes through lib/rehab/programs, which checks that the patient
 * is on this physiotherapist's caseload - a server action is reachable on its
 * own, so the page that rendered the button is not trusted.
 */

import { revalidatePath } from 'next/cache';
import { requireReminderPhysio } from '@/lib/physios/access';
import {
  assignProgram,
  assignProgramDays,
  removeProgramExercise,
  ProgramError,
  type SessionRequests,
} from '@/lib/phase1/programs';
import type { SessionTimeOfDay } from '@/lib/rehab/sessionTiming';
import { isReminderPatient } from '@/lib/phase1/patients';

const NOT_IN_REMINDER = { ok: false, message: 'Add this patient to Reminder first.' };

export interface AssignState {
  ok: boolean;
  message: string;
}

const SLOTS: SessionTimeOfDay[] = ['morning', 'afternoon', 'evening'];

/**
 * The session choices a physiotherapist may make: one session, Morning +
 * Evening, or Morning + Afternoon. Afternoon + Evening is not offered.
 * Joined in SLOTS order, so Morning + Afternoon arrives as 'morning+afternoon'.
 */
const ALLOWED = ['morning', 'afternoon', 'evening', 'morning+evening', 'morning+afternoon'];
/** Twelve weeks of every day. */
const MAX_DAYS = 84;

function refresh(patientId: string) {
  revalidatePath(`/dashboard/physio/reminder/${patientId}`);
  revalidatePath('/dashboard/physio/reminder');
}

function failure(error: unknown, fallback: string): AssignState {
  if (error instanceof ProgramError) return { ok: false, message: error.message };
  console.error(`[assign] ${fallback}`, error);
  return { ok: false, message: fallback };
}

/**
 * Assign each session its own exercises on each of `dates` - e.g. some for
 * the morning, others for the evening. Only the sessions with exercises are
 * written; any other session already on those days is left as it is.
 */
export async function assignExercisesAction(
  patientId: string,
  dates: string[],
  sessions: SessionRequests
): Promise<AssignState> {
  const user = await requireReminderPhysio();
  if (!(await isReminderPatient(user.uid, patientId))) return NOT_IN_REMINDER;

  const chosen = SLOTS.filter((s) => (sessions?.[s]?.length ?? 0) > 0);
  if (!chosen.length) return { ok: false, message: 'Add at least one exercise.' };
  if (!ALLOWED.includes(chosen.join('+'))) {
    return { ok: false, message: 'Pick Morning, Afternoon or Evening, or Morning + Evening, or Morning + Afternoon.' };
  }
  if (!dates.length) return { ok: false, message: 'Pick at least one day.' };
  if (dates.length > MAX_DAYS) return { ok: false, message: `Assign at most ${MAX_DAYS} days at a time.` };

  try {
    const picked: SessionRequests = Object.fromEntries(chosen.map((s) => [s, sessions[s]]));
    const days = await assignProgramDays(user.uid, patientId, dates, picked);
    refresh(patientId);
    const summary = chosen.map((s) => `${sessions[s]!.length} ${s}`).join(', ');
    return { ok: true, message: `Assigned ${summary} on ${days} day${days === 1 ? '' : 's'}.` };
  } catch (error) {
    return failure(error, 'Could not assign those exercises. Please try again.');
  }
}

/**
 * Clear one day: only the given sessions (e.g. just the evening), or - with
 * none given - every session on it.
 */
export async function clearDayAction(
  patientId: string,
  date: string,
  slots?: SessionTimeOfDay[]
): Promise<AssignState> {
  const user = await requireReminderPhysio();
  if (!(await isReminderPatient(user.uid, patientId))) return NOT_IN_REMINDER;

  const which = slots?.length ? SLOTS.filter((s) => slots.includes(s)) : SLOTS;
  try {
    await assignProgram(user.uid, patientId, date, Object.fromEntries(which.map((s) => [s, []])));
    refresh(patientId);
    return {
      ok: true,
      message: which.length === SLOTS.length ? 'Day cleared.' : `${which.map(label).join(' and ')} cleared.`,
    };
  } catch (error) {
    return failure(error, 'Could not clear that day. Please try again.');
  }
}

/** Remove one exercise from one session of one day. */
export async function removeExerciseAction(
  patientId: string,
  date: string,
  slot: SessionTimeOfDay | null,
  instanceId: string
): Promise<AssignState> {
  const user = await requireReminderPhysio();
  if (!(await isReminderPatient(user.uid, patientId))) return NOT_IN_REMINDER;
  if (slot !== null && !SLOTS.includes(slot)) return { ok: false, message: 'Pick a valid session.' };

  try {
    await removeProgramExercise(user.uid, patientId, date, slot, String(instanceId));
    refresh(patientId);
    return { ok: true, message: 'Exercise removed.' };
  } catch (error) {
    return failure(error, 'Could not remove that exercise. Please try again.');
  }
}

const label = (s: SessionTimeOfDay) => s.charAt(0).toUpperCase() + s.slice(1);
