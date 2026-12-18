/**
 * Workout Sessions - Scheduled workout sessions with timing
 *
 * Links rehab_programs (exercises for a day) with scheduling metadata (time, status).
 * Appears on the physio's calendar as colored blocks alongside appointments.
 *
 * Collection: workout_sessions
 * Document ID: auto-generated (allows multiple sessions per patient per day)
 */

import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { ALL_TIME_OF_DAY, type SessionTimeOfDay } from './sessionTiming';

export const WORKOUT_SESSIONS = 'workout_sessions';

export class WorkoutSessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkoutSessionError';
  }
}

// Re-exported so existing server-side imports from this module keep working.
export { ALL_TIME_OF_DAY, type SessionTimeOfDay };

export interface WorkoutSession {
  id: string;
  patientUid: string;
  physioUid: string;

  /** YYYY-MM-DD */
  date: string;

  /** Time of day category */
  timeOfDay: SessionTimeOfDay;

  /** Optional specific time in HH:MM format (24-hour) */
  specificTime?: string;

  /** Reference to the rehab_program document id (patientId_date) */
  programId: string;

  /** Number of exercises in this session */
  exerciseCount: number;

  /** Session status */
  status: 'scheduled' | 'completed' | 'missed' | 'cancelled';

  /** Special instructions for the patient */
  notes?: string;

  createdAt: Timestamp;
  updatedAt: Timestamp;

  /** When patient marked it complete (null if not completed) */
  completedAt?: Timestamp | null;

  /** When missed (auto-set if past date and not completed) */
  missedAt?: Timestamp | null;

  /** Who cancelled and why */
  cancelledBy?: string;
  cancellationReason?: string;
}

export interface WorkoutSessionDraft {
  patientUid: string;
  date: string;
  timeOfDay: SessionTimeOfDay;
  specificTime?: string;
  programId: string;
  exerciseCount: number;
  notes?: string;
}

/**
 * Create a new workout session (or update existing one for the same date + program)
 */
export async function createWorkoutSession(
  physioUid: string,
  draft: WorkoutSessionDraft
): Promise<string> {
  // Validate required fields
  if (!draft.patientUid) throw new WorkoutSessionError('Patient UID is required.');
  if (!draft.date) throw new WorkoutSessionError('Date is required.');
  if (!draft.timeOfDay) throw new WorkoutSessionError('Time of day is required.');
  if (!draft.programId) throw new WorkoutSessionError('Program ID is required.');

  // Validate date format
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(draft.date)) {
    throw new WorkoutSessionError('Invalid date format. Use YYYY-MM-DD.');
  }

  // Validate specific time if provided
  if (draft.specificTime) {
    const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (!timePattern.test(draft.specificTime)) {
      throw new WorkoutSessionError('Invalid time format. Use HH:MM (24-hour).');
    }
  }

  // Check if a session already exists for this patient + date + program + time
  // of day. A day's program can now hold a separate session per time of day,
  // so matching on programId alone would find (and overwrite) the wrong slot's
  // session once more than one exists for the same day.
  const existingSessionSnapshot = await adminDb
    .collection(WORKOUT_SESSIONS)
    .where('patientUid', '==', draft.patientUid)
    .where('date', '==', draft.date)
    .where('programId', '==', draft.programId)
    .where('timeOfDay', '==', draft.timeOfDay)
    .where('status', 'in', ['scheduled', 'completed']) // Don't match cancelled/missed
    .limit(1)
    .get();

  const now = Timestamp.now();

  if (!existingSessionSnapshot.empty) {
    // Update existing session
    const existingDoc = existingSessionSnapshot.docs[0];
    await existingDoc.ref.update({
      timeOfDay: draft.timeOfDay,
      ...(draft.specificTime && { specificTime: draft.specificTime }),
      exerciseCount: draft.exerciseCount,
      ...(draft.notes && { notes: draft.notes }),
      updatedAt: now,
    });
    return existingDoc.id;
  }

  // Create new session
  const ref = adminDb.collection(WORKOUT_SESSIONS).doc();

  const session: Omit<WorkoutSession, 'id'> = {
    patientUid: draft.patientUid,
    physioUid,
    date: draft.date,
    timeOfDay: draft.timeOfDay,
    ...(draft.specificTime && { specificTime: draft.specificTime }), // Only include if defined
    programId: draft.programId,
    exerciseCount: draft.exerciseCount,
    ...(draft.notes && { notes: draft.notes }), // Only include if defined
    status: 'scheduled',
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    missedAt: null,
  };

  await ref.set(session);

  return ref.id;
}

/**
 * Get workout sessions for a date range (for calendar view)
 */
export async function getWorkoutSessions(
  physioUid: string,
  startDate: string,
  endDate: string
): Promise<WorkoutSession[]> {
  const snapshot = await adminDb
    .collection(WORKOUT_SESSIONS)
    .where('physioUid', '==', physioUid)
    .where('date', '>=', startDate)
    .where('date', '<=', endDate)
    .get();

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  } as WorkoutSession));
}

/**
 * Get sessions for a specific patient
 */
export async function getPatientSessions(
  patientUid: string,
  limit = 30
): Promise<WorkoutSession[]> {
  const snapshot = await adminDb
    .collection(WORKOUT_SESSIONS)
    .where('patientUid', '==', patientUid)
    .orderBy('date', 'desc')
    .limit(limit)
    .get();

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  } as WorkoutSession));
}

/**
 * Update session status
 */
export async function updateSessionStatus(
  sessionId: string,
  status: 'completed' | 'missed' | 'cancelled',
  metadata?: {
    cancelledBy?: string;
    cancellationReason?: string;
  }
): Promise<void> {
  const ref = adminDb.collection(WORKOUT_SESSIONS).doc(sessionId);
  const doc = await ref.get();

  if (!doc.exists) {
    throw new WorkoutSessionError('Session not found.');
  }

  const updateData: any = {
    status,
    updatedAt: Timestamp.now(),
  };

  if (status === 'completed') {
    updateData.completedAt = Timestamp.now();
  } else if (status === 'missed') {
    updateData.missedAt = Timestamp.now();
  } else if (status === 'cancelled') {
    updateData.cancelledBy = metadata?.cancelledBy;
    updateData.cancellationReason = metadata?.cancellationReason;
  }

  await ref.update(updateData);
}

/**
 * Update session timing
 */
export async function updateSessionTiming(
  sessionId: string,
  timeOfDay: SessionTimeOfDay,
  specificTime?: string
): Promise<void> {
  const ref = adminDb.collection(WORKOUT_SESSIONS).doc(sessionId);
  const doc = await ref.get();

  if (!doc.exists) {
    throw new WorkoutSessionError('Session not found.');
  }

  // Validate specific time if provided
  if (specificTime) {
    const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (!timePattern.test(specificTime)) {
      throw new WorkoutSessionError('Invalid time format. Use HH:MM (24-hour).');
    }
  }

  await ref.update({
    timeOfDay,
    specificTime: specificTime || null,
    updatedAt: Timestamp.now(),
  });
}

/**
 * Keep a day's scheduled sessions in step with the program just saved for it,
 * one per time-of-day slot that now has exercises.
 *
 * Saving does not ask for a time again: a slot gaining its first exercises
 * gets a plain scheduled session (morning/afternoon/evening, no specific time
 * or notes - the physio can add those afterwards from the calendar), a slot
 * whose count changed has its existing session's count corrected, and a slot
 * emptied of exercises loses its session rather than leaving a zero-exercise
 * visit on the calendar. Only `scheduled` sessions are touched - a completed
 * or missed one is history.
 *
 * Equality filters only, so the automatic single-field indexes serve it.
 */
export async function syncDaySessions(
  physioUid: string,
  patientUid: string,
  date: string,
  programId: string,
  slotCounts: Partial<Record<SessionTimeOfDay, number>>
): Promise<void> {
  for (const timeOfDay of ALL_TIME_OF_DAY) {
    const exerciseCount = slotCounts[timeOfDay] ?? 0;

    if (exerciseCount > 0) {
      await createWorkoutSession(physioUid, { patientUid, date, timeOfDay, programId, exerciseCount });
      continue;
    }

    const existing = await adminDb
      .collection(WORKOUT_SESSIONS)
      .where('physioUid', '==', physioUid)
      .where('patientUid', '==', patientUid)
      .where('date', '==', date)
      .where('programId', '==', programId)
      .where('timeOfDay', '==', timeOfDay)
      .where('status', '==', 'scheduled')
      .limit(1)
      .get();

    if (!existing.empty) {
      await existing.docs[0].ref.delete();
    }
  }
}

/**
 * Delete a workout session
 */
export async function deleteWorkoutSession(sessionId: string): Promise<void> {
  const ref = adminDb.collection(WORKOUT_SESSIONS).doc(sessionId);
  await ref.delete();
}

/**
 * Check for missed sessions and update their status
 * (Called by a Cloud Function or when loading the calendar)
 */
export async function markMissedSessions(): Promise<number> {
  const today = new Date().toISOString().split('T')[0];

  const snapshot = await adminDb
    .collection(WORKOUT_SESSIONS)
    .where('status', '==', 'scheduled')
    .where('date', '<', today)
    .get();

  const batch = adminDb.batch();
  const now = Timestamp.now();

  snapshot.docs.forEach((doc) => {
    batch.update(doc.ref, {
      status: 'missed',
      missedAt: now,
      updatedAt: now,
    });
  });

  await batch.commit();

  return snapshot.size;
}
