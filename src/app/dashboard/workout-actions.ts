'use server';

/**
 * Server actions for rehab workouts and rehab programs.
 *
 * Doctors author the exercise catalogue; physiotherapists assign it to their
 * patients a day at a time. Every action re-checks the role rather than
 * trusting the page that rendered the button, because a server action is
 * reachable on its own.
 */

import { hasFirstAssessment } from '@/lib/assessments/firstAssessment';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/data/scope';
import {
  createWorkout,
  deleteWorkout,
  updateWorkout,
  WorkoutError,
  type WorkoutDraft,
} from '@/lib/rehab/workouts';
import {
  assignProgram,
  getProgram,
  getWeekPrograms,
  recentPrograms,
  programId as rehabProgramId,
  ProgramError,
  type RehabProgram,
  type SessionRequests,
} from '@/lib/rehab/programs';
import {
  createWorkoutSession,
  syncDaySessions,
  getWorkoutSessions,
  updateSessionStatus,
  updateSessionTiming,
  deleteWorkoutSession,
  WorkoutSessionError,
  type WorkoutSessionDraft,
  type WorkoutSession,
  type SessionTimeOfDay,
} from '@/lib/rehab/workoutSessions';

export interface WorkoutActionState {
  ok: boolean;
  message: string;
}

export interface ProgramState extends WorkoutActionState {
  program?: RehabProgram | null;
  recent?: RehabProgram[];
}

export interface WeekState extends WorkoutActionState {
  /** Keyed by date; days with nothing assigned are absent. */
  week?: Record<string, RehabProgram>;
}

/** Both roles read the catalogue, so both routes are refreshed after a change. */
function revalidateWorkouts() {
  revalidatePath('/dashboard/admin/rehab-workouts');
  revalidatePath('/dashboard/physio/rehab-workouts');
}

function toState(error: unknown, fallback: string): WorkoutActionState {
  if (error instanceof WorkoutError || error instanceof ProgramError || error instanceof WorkoutSessionError) {
    return { ok: false, message: error.message };
  }
  console.error(`[rehab] ${fallback}`, error);
  return { ok: false, message: fallback };
}

/* ---------- Rehab workouts (doctor authors) ---------- */

export async function createWorkoutAction(draft: WorkoutDraft): Promise<WorkoutActionState> {
  await requireRole('doctor');

  try {
    await createWorkout(draft);
    revalidateWorkouts();
    return { ok: true, message: `${draft.name.trim()} added.` };
  } catch (error) {
    return toState(error, 'Could not add that exercise. Please try again.');
  }
}

export async function updateWorkoutAction(
  originalId: string,
  draft: WorkoutDraft
): Promise<WorkoutActionState> {
  await requireRole('doctor');

  try {
    await updateWorkout(originalId, draft);
    revalidateWorkouts();
    return { ok: true, message: `${draft.name.trim()} updated.` };
  } catch (error) {
    return toState(error, 'Could not save those changes. Please try again.');
  }
}

export async function deleteWorkoutAction(exerciseId: string): Promise<WorkoutActionState> {
  await requireRole('doctor');

  try {
    await deleteWorkout(exerciseId);
    revalidateWorkouts();
    return { ok: true, message: 'Exercise removed.' };
  } catch (error) {
    return toState(error, 'Could not remove that exercise. Please try again.');
  }
}

/* ---------- Rehab programs (physio assigns) ---------- */

/** Load one day, so changing patient or date does not reload the page. */
export async function loadProgramAction(patientId: string, date: string): Promise<ProgramState> {
  await requireRole('physio');

  try {
    const [program, recent] = await Promise.all([
      getProgram(patientId, date),
      recentPrograms(patientId),
    ]);
    return { ok: true, message: '', program, recent };
  } catch (error) {
    return toState(error, 'Could not load that day.');
  }
}

/** One week for one patient, so moving between weeks does not reload the page. */
export async function loadWeekAction(patientId: string, dates: string[]): Promise<WeekState> {
  await requireRole('physio');

  try {
    return { ok: true, message: '', week: await getWeekPrograms(patientId, dates) };
  } catch (error) {
    return toState(error, 'Could not load that week.');
  }
}

export async function assignProgramAction(
  patientId: string,
  date: string,
  sessions: SessionRequests
): Promise<ProgramState> {
  const user = await requireRole('physio');

  // No program before the first assessment (lib/assessments/firstAssessment).
  if (!(await hasFirstAssessment(patientId).catch(() => true))) {
    return { ok: false, message: 'Complete this patient\'s first assessment before assigning a program.' };
  }

  try {
    const program = await assignProgram(user.uid, patientId, date, sessions);

    // The calendar's sessions for this day follow the program, one per
    // time-of-day slot. A failure here must not report the save itself as
    // failed - the program is stored.
    try {
      const slotCounts: Partial<Record<SessionTimeOfDay, number>> = {};
      for (const [slot, exercises] of Object.entries(program?.sessions ?? {})) {
        slotCounts[slot as SessionTimeOfDay] = exercises?.length ?? 0;
      }
      await syncDaySessions(user.uid, patientId, date, rehabProgramId(patientId, date), slotCounts);
    } catch (error) {
      console.error('[workouts] could not update the scheduled sessions', error);
    }

    revalidatePath('/dashboard/physio/rehab-program');
    revalidatePath('/dashboard/physio/calendar');

    return {
      ok: true,
      message: program ? `Workouts assigned for ${date}.` : `Cleared the workouts for ${date}.`,
      program,
    };
  } catch (error) {
    return toState(error, 'Could not assign those workouts. Please try again.');
  }
}

/* ---------- Workout sessions (physio schedules) ---------- */

export interface WorkoutSessionState extends WorkoutActionState {
  sessionId?: string;
}

/**
 * Create a workout session with timing
 */
export async function createWorkoutSessionAction(
  draft: WorkoutSessionDraft
): Promise<WorkoutSessionState> {
  const user = await requireRole('physio');

  try {
    const sessionId = await createWorkoutSession(user.uid, draft);
    revalidatePath('/dashboard/physio/calendar');
    revalidatePath('/dashboard/physio/rehab-program');

    return {
      ok: true,
      message: `Session scheduled for ${draft.date}.`,
      sessionId,
    };
  } catch (error) {
    return toState(error, 'Could not schedule that session. Please try again.');
  }
}

/**
 * Update session timing (change time of day or specific time)
 */
export async function updateSessionTimingAction(
  sessionId: string,
  timeOfDay: SessionTimeOfDay,
  specificTime?: string
): Promise<WorkoutActionState> {
  await requireRole('physio');

  try {
    await updateSessionTiming(sessionId, timeOfDay, specificTime);
    revalidatePath('/dashboard/physio/calendar');

    return { ok: true, message: 'Session timing updated.' };
  } catch (error) {
    return toState(error, 'Could not update that session. Please try again.');
  }
}

/**
 * Mark session as completed
 */
export async function completeSessionAction(sessionId: string): Promise<WorkoutActionState> {
  await requireRole('physio');

  try {
    await updateSessionStatus(sessionId, 'completed');
    revalidatePath('/dashboard/physio/calendar');

    return { ok: true, message: 'Session marked as completed.' };
  } catch (error) {
    return toState(error, 'Could not update that session. Please try again.');
  }
}

/**
 * Cancel a workout session
 */
export async function cancelSessionAction(
  sessionId: string,
  reason?: string
): Promise<WorkoutActionState> {
  const user = await requireRole('physio');

  try {
    await updateSessionStatus(sessionId, 'cancelled', {
      cancelledBy: user.uid,
      cancellationReason: reason,
    });
    revalidatePath('/dashboard/physio/calendar');

    return { ok: true, message: 'Session cancelled.' };
  } catch (error) {
    return toState(error, 'Could not cancel that session. Please try again.');
  }
}

/**
 * Delete a workout session
 */
export async function deleteSessionAction(sessionId: string): Promise<WorkoutActionState> {
  await requireRole('physio');

  try {
    await deleteWorkoutSession(sessionId);
    revalidatePath('/dashboard/physio/calendar');

    return { ok: true, message: 'Session deleted.' };
  } catch (error) {
    return toState(error, 'Could not delete that session. Please try again.');
  }
}
