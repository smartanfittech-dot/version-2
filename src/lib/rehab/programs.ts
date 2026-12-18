/**
 * Smartan Rehab - Rehab programs
 *
 * A program is the workouts a physiotherapist assigns to one patient for one
 * day, stored in /rehab_programs.
 *
 * The program stores its own copy of each exercise rather than pointing at the
 * catalogue. Editing an exercise later must not rewrite a day already given to
 * a patient - a clinical record should say what was actually prescribed.
 *
 * The document id is `${patientId}_${date}`, so a day cannot be assigned twice
 * and reading one day is a direct lookup rather than a query. This id and the
 * flat `exercises` field are a contract the mobile app reads directly
 * (docs/MOBILE_CONTRACT.md) - changing either needs cross-team agreement
 * before deploy, so a day can now hold up to three sessions (morning,
 * afternoon, evening, see `sessions`) while `exercises` keeps being the same
 * flat, ordered union of all of them for any reader that has not been updated
 * to look at `sessions`.
 */

import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { isPhysioPatient } from '@/shared/physioMembership';
import { DEFAULT_HOLD_SECONDS, readMeasure } from './prescription';
import { REHAB_WORKOUTS } from './workouts';
import { ALL_TIME_OF_DAY as TIME_OF_DAY_ORDER, type SessionTimeOfDay } from './sessionTiming';

export const REHAB_PROGRAMS = 'rehab_programs';

export class ProgramError extends Error {}

export interface ProgramExercise {
  /** Unique per row, so the same exercise can appear twice in one day. */
  instanceId: string;
  exerciseId: string;
  name: string;
  muscle: string;
  /** Standing, sitting or lying. */
  position: string;
  /** Prescribed for this day; seeded from the catalogue, then editable. */
  sets: number;
  /**
   * How the sets are measured: counted reps, a held time, or both. Both means
   * `reps` reps per set with each one held for `timeLimit`.
   *
   * Optional because days written before this carry neither flag. Read them
   * through `readMeasure`, which treats an absent pair as counted reps - which
   * is what every one of those days was.
   */
  useReps?: boolean;
  useTime?: boolean;
  /**
   * Only the measure that applies is stored. A reps-only row has `reps` and no
   * `timeLimit`; a timed row has `timeLimit` and no `reps`; a row that is both
   * has both. A leftover `reps: 10` on a timed row is not a prescription, and
   * anything reading the document - the patient app most of all - should not
   * have to know which of two numbers to believe.
   */
  reps?: number;
  /** Seconds to hold. */
  timeLimit?: number;
  /** A note to the patient for this exercise on this day. */
  notes: string;
  /**
   * Copied in with the rest, so the patient app can render the day without a
   * second read of the catalogue. Like the name and reps, it is a snapshot: a
   * later image change in the catalogue does not alter a day already assigned.
   */
  image: string;
  /**
   * Which session of the day this row belongs to. Written on every row, so a
   * reader of the flat `exercises` list (the mobile app) can tell a morning
   * exercise from an evening one without reading `sessions`. Absent on days
   * saved before it existed.
   */
  timeOfDay?: SessionTimeOfDay;
}

export interface RehabProgram {
  id: string;
  patientId: string;
  /** YYYY-MM-DD. */
  date: string;
  /** Flat union of every session below, in `TIME_OF_DAY_ORDER` - the shape older readers (the mobile app) already expect. */
  exercises: ProgramExercise[];
  /**
   * The same exercises, split by time of day. A day written before this field
   * existed has none, so callers reading an older document should treat it as
   * one undivided session rather than assume a slot.
   */
  sessions: Partial<Record<SessionTimeOfDay, ProgramExercise[]>>;
  status: 'assigned' | 'completed';
  updatedAt: string | null;
}

/** Dates are plain YYYY-MM-DD, so no timezone can shift a day. */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function programId(patientId: string, date: string): string {
  return `${patientId}_${date}`;
}

/**
 * Confirm the physiotherapist may assign to this patient.
 *
 * Patients are /users records written by the patient app; membership is read
 * from that document by `isPhysioPatient`. A physiotherapist works only
 * their own caseload; checked here because a server action is reachable on its
 * own and uids are guessable.
 */
async function assignedPatient(physioUid: string, patientId: string) {
  const doc = await adminDb.collection('users').doc(patientId).get();
  if (!doc.exists) throw new ProgramError('That patient no longer exists.');

  if (!isPhysioPatient(doc.data() ?? {}, physioUid)) {
    // Same message as "not found", so ids cannot be probed for existence.
    throw new ProgramError('That patient no longer exists.');
  }

  return doc;
}

/** What the caller asks for; the catalogue fills in the rest. */
export interface ExerciseRequest {
  exerciseId: string;
  instanceId?: string;
  sets?: number;
  reps?: number;
  /** Omitted by callers that only prescribe reps; read as reps-only. */
  useReps?: boolean;
  useTime?: boolean;
  timeLimit?: number | null;
  notes?: string;
}

/**
 * Resolve requested exercises into the rows stored on the program.
 *
 * An exercise appears at most ONCE in a day. Prescribing the same movement
 * twice on the same date is not a thing a physiotherapist does - they change
 * the sets and reps of the one entry instead - so a repeat is a mistake rather
 * than an intention.
 *
 * The planner already prevents it, so a duplicate arriving here means a stale
 * page or a hand-made request. The first occurrence wins: it carries the sets
 * and reps the physiotherapist actually chose, and keeping it preserves the
 * order of the day. Collapsing is preferred to rejecting, because refusing
 * would strand a physiotherapist on a save they cannot fix from the screen.
 */
async function snapshot(requests: ExerciseRequest[]): Promise<ProgramExercise[]> {
  if (!requests.length) return [];

  const seen = new Set<string>();
  const unique = requests.filter((r) => {
    const id = r.exerciseId.trim();
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  const ids = [...seen];
  const docs = await adminDb.getAll(
    ...ids.map((id) => adminDb.collection(REHAB_WORKOUTS).doc(id))
  );
  const found = new Map(docs.filter((d) => d.exists).map((d) => [d.id, d.data() ?? {}]));

  const missing = ids.filter((id) => !found.has(id));
  if (missing.length) {
    throw new ProgramError(`These exercises no longer exist: ${missing.join(', ')}`);
  }

  const whole = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(999, Math.round(v))) : fallback;

  return unique.map((r, index) => {
    const d = found.get(r.exerciseId) ?? {};
    const measure = readMeasure(r);
    // Firestore rejects an explicit `undefined`, and this project does not set
    // ignoreUndefinedProperties - so the unused measure is left off the object
    // rather than written as undefined or null. `exercises` is an array, which
    // a merging write replaces whole, so no stale key survives a re-save.
    return {
      instanceId: r.instanceId || `${r.exerciseId}-${index}-${Date.now()}`,
      exerciseId: r.exerciseId,
      name: String(d.exercise_name ?? r.exerciseId),
      muscle: String(d.muscle_position ?? ''),
      position: String(d.position ?? ''),
      sets: whole(r.sets, 3),
      useReps: measure.useReps,
      useTime: measure.useTime,
      ...(measure.useReps ? { reps: whole(r.reps, whole(d.reps, 10)) } : {}),
      // A hold of zero is not a hold; clamp it to the default rather than
      // storing a timed row the patient app would render as "0s".
      ...(measure.useTime
        ? { timeLimit: Math.max(1, whole(r.timeLimit, DEFAULT_HOLD_SECONDS)) }
        : {}),
      notes: String(r.notes ?? '').slice(0, 500),
      image: String(d.exercise_img ?? ''),
    };
  });
}

function toProgram(id: string, d: Record<string, unknown>): RehabProgram {
  const updated = d.updated_at as { toDate?: () => Date } | undefined;
  const exercises = Array.isArray(d.exercises) ? (d.exercises as ProgramExercise[]) : [];
  return {
    id,
    patientId: String(d.patient_id ?? ''),
    date: String(d.program_date ?? ''),
    exercises,
    sessions: (d.sessions as RehabProgram['sessions']) ?? {},
    status: d.status === 'completed' ? 'completed' : 'assigned',
    updatedAt: updated?.toDate ? updated.toDate().toISOString() : null,
  };
}

/** One patient's program for one day, or null when nothing is assigned. */
export async function getProgram(patientId: string, date: string): Promise<RehabProgram | null> {
  if (!DATE_PATTERN.test(date)) throw new ProgramError('Pick a valid date.');

  const doc = await adminDb.collection(REHAB_PROGRAMS).doc(programId(patientId, date)).get();
  return doc.exists ? toProgram(doc.id, doc.data() ?? {}) : null;
}

/**
 * What a caller sends for one day: a patch, not a full-day overwrite. A slot
 * absent from this object is left exactly as it was on the server - callers
 * that only know about one session (there is at least one older caller that
 * still does) must not have to know about, or accidentally wipe, the others.
 * An explicit empty array for a slot clears it.
 */
export type SessionRequests = Partial<Record<SessionTimeOfDay, ExerciseRequest[]>>;

/**
 * Assign a day's workouts. `sessions` patches one or more time-of-day slots;
 * any slot it does not mention is left as it was. A day left with no
 * exercises in any slot is deleted rather than kept as an empty program, so
 * "nothing assigned" has one representation.
 */
export async function assignProgram(
  physioUid: string,
  patientId: string,
  date: string,
  sessions: SessionRequests
): Promise<RehabProgram | null> {
  await assignedPatient(physioUid, patientId);
  return assignProgramUnchecked(physioUid, patientId, date, sessions);
}

/**
 * Assign the same sessions to many days at once - a first assessment's plan
 * spread over its weekdays and weeks. The caseload check runs once; each day
 * is then patched exactly as `assignProgram` would, so a slot not mentioned
 * is left alone on every day. Returns the number of days written.
 *
 * `alsoPrescribed` are exercises the patient's other conditions prescribe:
 * their rows stay in a patched slot, beside the new ones.
 */
export async function assignProgramDays(
  physioUid: string,
  patientId: string,
  dates: string[],
  sessions: SessionRequests,
  alsoPrescribed: ReadonlySet<string> = new Set()
): Promise<number> {
  await assignedPatient(physioUid, patientId);

  const unique = [...new Set(dates)].filter((d) => DATE_PATTERN.test(d));
  // A few at a time: each day is a read and a write, and twelve weeks of
  // every day is 84 of them.
  const CHUNK = 8;
  for (let i = 0; i < unique.length; i += CHUNK) {
    await Promise.all(
      unique
        .slice(i, i + CHUNK)
        .map((date) => assignProgramUnchecked(physioUid, patientId, date, sessions, alsoPrescribed))
    );
  }
  return unique.length;
}

/**
 * The write itself, with NO access check.
 *
 * Private by convention: both public entry points check first, each in the way
 * its version demands - version 1 through `isPhysioPatient`, version 2 through
 * patient_links or care_team.
 */
async function assignProgramUnchecked(
  physioUid: string,
  patientId: string,
  date: string,
  sessions: SessionRequests,
  alsoPrescribed: ReadonlySet<string> = new Set()
): Promise<RehabProgram | null> {
  if (!DATE_PATTERN.test(date)) throw new ProgramError('Pick a valid date.');

  const ref = adminDb.collection(REHAB_PROGRAMS).doc(programId(patientId, date));

  // Start from what is already there, so a caller patching one slot (or an
  // older caller that only knows one flat list) cannot erase another.
  const existingDoc = await ref.get();
  const existingSessions =
    (existingDoc.exists ? (existingDoc.data()?.sessions as RehabProgram['sessions']) : undefined) ?? {};

  const resolvedSessions: Partial<Record<SessionTimeOfDay, ProgramExercise[]>> = { ...existingSessions };
  for (const slot of TIME_OF_DAY_ORDER) {
    if (!(slot in sessions)) continue; // not part of this patch - leave it as stored

    const rows = await snapshot(sessions[slot] ?? []);
    const kept = (resolvedSessions[slot] ?? []).filter(
      (e) => alsoPrescribed.has(e.exerciseId) && !rows.some((r) => r.exerciseId === e.exerciseId)
    );
    if (kept.length + rows.length) resolvedSessions[slot] = [...kept, ...rows];
    else delete resolvedSessions[slot]; // an explicit empty list clears the slot
  }
  return writeDay(ref, physioUid, patientId, date, resolvedSessions);
}

/**
 * Add rows to many days, keeping everything each day has: a reopened
 * condition's new exercises. An exercise a slot has already is not added
 * again, and a day that gains nothing is not written. Returns the days written.
 */
export async function addToProgramDays(
  physioUid: string,
  patientId: string,
  dates: string[],
  sessions: SessionRequests
): Promise<number> {
  await assignedPatient(physioUid, patientId);
  const wanted = await Promise.all(TIME_OF_DAY_ORDER.map((slot) => snapshot(sessions[slot] ?? [])));
  let written = 0;
  for (const date of [...new Set(dates)].filter((d) => DATE_PATTERN.test(d))) {
    const ref = adminDb.collection(REHAB_PROGRAMS).doc(programId(patientId, date));
    const resolvedSessions: Partial<Record<SessionTimeOfDay, ProgramExercise[]>> = { ...((await ref.get()).data()?.sessions ?? {}) };
    let gained = false;
    TIME_OF_DAY_ORDER.forEach((slot, i) => {
      const there = resolvedSessions[slot] ?? [];
      const rows = wanted[i].filter((r) => !there.some((e) => e.exerciseId === r.exerciseId));
      if (!rows.length) return;
      resolvedSessions[slot] = [...there, ...rows];
      gained = true;
    });
    if (!gained) continue;
    await writeDay(ref, physioUid, patientId, date, resolvedSessions);
    written += 1;
  }
  return written;
}

/** Write a day's sessions, with the flat list the mobile app reads; a day left with none is deleted. */
async function writeDay(
  ref: FirebaseFirestore.DocumentReference,
  physioUid: string,
  patientId: string,
  date: string,
  resolvedSessions: Partial<Record<SessionTimeOfDay, ProgramExercise[]>>
): Promise<RehabProgram | null> {
  // Every row says which session it is in - including rows kept from an
  // earlier save, which may predate the field.
  for (const slot of TIME_OF_DAY_ORDER) {
    const rows = resolvedSessions[slot];
    if (rows) resolvedSessions[slot] = rows.map((e) => ({ ...e, timeOfDay: slot }));
  }

  // The mobile app still reads this flat list - keep it the ordered union of
  // every slot rather than change its shape. Each row carries `timeOfDay`.
  const exercises = TIME_OF_DAY_ORDER.flatMap((slot) => resolvedSessions[slot] ?? []);

  if (!exercises.length) {
    await ref.delete().catch(() => {});
    return null;
  }

  await ref.set(
    {
      patient_id: patientId,
      program_date: date,
      physio_id: physioUid,
      exercises,
      exercise_ids: exercises.map((e) => e.exerciseId),
      sessions: resolvedSessions,
      status: 'assigned',
      updated_at: Timestamp.now(),
    },
    { merge: true }
  );

  return toProgram(ref.id, {
    patient_id: patientId,
    program_date: date,
    exercises,
    sessions: resolvedSessions,
    status: 'assigned',
  });
}


/** Recent programs for a patient, newest first. */
export async function recentPrograms(patientId: string, limit = 14): Promise<RehabProgram[]> {
  const snap = await adminDb
    .collection(REHAB_PROGRAMS)
    .where('patient_id', '==', patientId)
    .get();

  return snap.docs
    .map((doc) => toProgram(doc.id, doc.data()))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

/**
 * Every day of one week for one patient, keyed by date.
 *
 * Seven document reads by id beat a range query here: the ids are known
 * (`{patientId}_{date}`), so there is no index to maintain and days with
 * nothing assigned simply come back missing.
 */
export async function getWeekPrograms(
  patientId: string,
  dates: string[]
): Promise<Record<string, RehabProgram>> {
  const valid = dates.filter((d) => DATE_PATTERN.test(d));
  if (!valid.length) return {};

  const docs = await adminDb.getAll(
    ...valid.map((d) => adminDb.collection(REHAB_PROGRAMS).doc(programId(patientId, d)))
  );

  const week: Record<string, RehabProgram> = {};
  for (const doc of docs) {
    if (!doc.exists) continue;
    const program = toProgram(doc.id, doc.data() ?? {});
    if (program.date) week[program.date] = program;
  }
  return week;
}
