/**
 * Smartan Rehab - Rehab workouts
 *
 * The exercise catalogue, authored by doctors and stored in /rehab_workouts.
 *
 * The document id IS the exercise id, matching how /doctors and /physios are
 * keyed by uid: one identifier, so the id field and the document can never
 * disagree. An exercise with a condition gets that condition's prefix
 * ("ANK-11" continuing "ANK-10", ...), matching the original library's ids;
 * one with no condition gets a plain sequential number ("1", "2", "3", ...).
 * Assigned automatically unless a physio types their own - see
 * `createWorkout` - because these ids are referenced by programs and by the
 * patient app and must stay unique and stable, which is also why editing an
 * existing exercise never lets the id change (see `updateWorkout`).
 */

import 'server-only';

import { FieldPath } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { POSITIONS } from '@/lib/rehab/positions';

export const REHAB_WORKOUTS = 'phase1_rehab_workouts';

export class WorkoutError extends Error {}

export interface Workout {
  /** The document id. */
  exerciseId: string;
  name: string;
  /** Body region, e.g. "Knee". */
  muscle: string;
  /** Standing, sitting or lying. Empty when it has not been set. */
  position: string;
  /** The position as written, e.g. "Quadruped" or "Side-lying". */
  positionDetail: string;
  /** The pain / condition this exercise treats, e.g. "Low back pain". */
  condition: string;
  /** A surgery this exercise is prescribed after, e.g. "ACL reconstruction". Empty when not related to one. */
  surgery: string;
  /** Exercise type, e.g. "Strength (quadriceps)". */
  category: string;
  /** Dose guidance. Dose stays a clinician decision. */
  dose: string;
  image: string;
  /** Demonstration video URL, e.g. an uploaded clip or a YouTube link. */
  video: string;
}

export type WorkoutDraft = Workout;

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Firestore document -> Workout. Shared with the template reader. */
export function toWorkout(id: string, d: Record<string, unknown>): Workout {
  return {
    exerciseId: id,
    name: text(d.exercise_name) || id,
    muscle: text(d.muscle_position),
    position: text(d.position),
    positionDetail: text(d.position_detail),
    condition: text(d.condition),
    surgery: text(d.surgery),
    category: text(d.category),
    dose: text(d.dose),
    image: text(d.exercise_img),
    video: text(d.exercise_video),
  };
}

function cleanFields(draft: WorkoutDraft) {
  const name = draft.name.trim();
  if (!name) throw new WorkoutError('Enter the exercise name.');

  // Blank is allowed - exercises added before this field existed have none -
  // but an unrecognised value is a mistake worth catching.
  const position = draft.position.trim().toLowerCase();
  if (position && !(POSITIONS as readonly string[]).includes(position)) {
    throw new WorkoutError(`Position must be one of: ${POSITIONS.join(', ')}.`);
  }

  return {
    exercise_name: name,
    muscle_position: draft.muscle.trim(),
    position,
    position_detail: draft.positionDetail.trim(),
    condition: draft.condition.trim(),
    surgery: draft.surgery.trim(),
    category: draft.category.trim(),
    dose: draft.dose.trim(),
    exercise_img: draft.image.trim(),
    exercise_video: draft.video.trim(),
  };
}

export async function listWorkouts(): Promise<Workout[]> {
  const snap = await adminDb.collection(REHAB_WORKOUTS).get();

  return snap.docs
    .map((doc) => toWorkout(doc.id, doc.data()))
    // Numeric id order (1, 2, 3, ...), not grouped by condition - the
    // condition tabs above the table do that filtering instead.
    .sort((a, b) => a.exerciseId.localeCompare(b.exerciseId, undefined, { numeric: true }));
}

const WORKOUT_COUNTER_REF = adminDb.collection('phase1_rehab_workouts_meta').doc('counter');

/**
 * The next plain sequential id ("1", "2", "3", ...), assigned atomically so
 * two physios adding an exercise at once never collide. Ids are never
 * reused, even once an exercise is deleted. Used when an exercise has no
 * condition to derive a prefix from.
 */
async function nextPlainExerciseId(): Promise<string> {
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(WORKOUT_COUNTER_REF);
    const next = (snap.exists ? (snap.data()?.value as number) : 0) + 1;
    tx.set(WORKOUT_COUNTER_REF, { value: next });
    return String(next);
  });
}

const PREFIX_ID = /^[A-Z]+-(\d+)$/;

/**
 * A document id cannot contain a slash, and "." / ".." are reserved path
 * segments. Checked here so a bad hand-typed id gives a clear message
 * instead of an obscure failure inside the SDK. Any string otherwise - it
 * does not have to look like an auto-generated one.
 */
const ID_PATTERN = /^[A-Za-z0-9 _-]{1,64}$/;

/**
 * Create a workout under a hand-typed id, refusing one already in use -
 * never silently overwriting an existing exercise. The only path besides the
 * automatic ones above, for a physio who wants a specific id (matching an
 * existing paper library, for instance).
 */
async function createWorkoutWithId(exerciseId: string, fields: ReturnType<typeof cleanFields>): Promise<void> {
  if (!ID_PATTERN.test(exerciseId)) {
    throw new WorkoutError('An exercise ID may use letters, numbers, spaces, hyphens and underscores only.');
  }

  const ref = adminDb.collection(REHAB_WORKOUTS).doc(exerciseId);
  if ((await ref.get()).exists) {
    throw new WorkoutError(`Exercise ID "${exerciseId}" is already in use.`);
  }

  // The id is stored in the document too, so exports and the patient app can
  // read it without carrying the document path around.
  await ref.set({ exercise_id: exerciseId, ...fields });
}

/**
 * A condition's prefix, as the original library's ids used it - "Ankle
 * sprain" -> "ANK" - the first three letters, uppercased, punctuation and
 * spacing dropped. Empty when the condition is blank.
 */
export function conditionPrefix(condition: string): string {
  return condition.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
}

/** Matches every exercise id starting with `prefix-`, as a Firestore id range. */
function prefixRange(prefix: string) {
  const start = `${prefix}-`;
  //  is a private-use codepoint that sorts after any ordinary text, so
  // this range catches every id starting with `prefix-` and nothing past it.
  const end = `${prefix}-`;
  return adminDb.collection(REHAB_WORKOUTS).where(FieldPath.documentId(), '>=', start).where(FieldPath.documentId(), '<', end);
}

function highestOf(ids: Iterable<string>): number {
  let max = 0;
  for (const id of ids) {
    const m = PREFIX_ID.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

/**
 * What the next id for `condition` would be, without reserving it - for
 * showing the physio what they are about to create. May be stale by the time
 * they submit, if someone else adds to the same condition first;
 * `createWorkout` re-checks for real.
 */
export async function peekNextExerciseId(condition: string): Promise<string> {
  const prefix = conditionPrefix(condition);
  if (!prefix) return '1';
  const snap = await prefixRange(prefix).select().get();
  const next = highestOf(snap.docs.map((d) => d.id)) + 1;
  return `${prefix}-${String(next).padStart(2, '0')}`;
}

/**
 * Create a workout under a condition's prefix ("ANK-11" continuing
 * "ANK-10", ...). The read (what's the highest number so far) and the write
 * (create that next one) happen in the same transaction, so two physios
 * adding to the same condition at once never collide - Firestore retries
 * whichever one loses the race against a range it already read.
 */
async function createPrefixedWorkout(prefix: string, fields: ReturnType<typeof cleanFields>): Promise<void> {
  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(prefixRange(prefix).select());
    const next = highestOf(snap.docs.map((d) => d.id)) + 1;
    const exerciseId = `${prefix}-${String(next).padStart(2, '0')}`;
    // The id is stored in the document too, so exports and the patient app
    // can read it without carrying the document path around.
    tx.create(adminDb.collection(REHAB_WORKOUTS).doc(exerciseId), { exercise_id: exerciseId, ...fields });
  });
}

/**
 * Create a workout. A physio may type their own id; left blank, one is
 * assigned automatically from the condition (or plain sequential, with none).
 */
export async function createWorkout(draft: WorkoutDraft): Promise<void> {
  const fields = cleanFields(draft);
  const manualId = draft.exerciseId.trim();

  if (manualId) {
    await createWorkoutWithId(manualId, fields);
    return;
  }

  const prefix = conditionPrefix(fields.condition);

  if (prefix) {
    await createPrefixedWorkout(prefix, fields);
    return;
  }

  const exerciseId = await nextPlainExerciseId();
  // The id is stored in the document too, so exports and the patient app can
  // read it without carrying the document path around.
  await adminDb
    .collection(REHAB_WORKOUTS)
    .doc(exerciseId)
    .set({ exercise_id: exerciseId, ...fields });
}

/** Update a workout. The id itself never changes. */
export async function updateWorkout(originalId: string, draft: WorkoutDraft): Promise<void> {
  const fields = cleanFields(draft);

  const original = adminDb.collection(REHAB_WORKOUTS).doc(originalId);
  if (!(await original.get()).exists) throw new WorkoutError('That exercise no longer exists.');

  await original.set({ exercise_id: originalId, ...fields }, { merge: true });
}

export async function deleteWorkout(exerciseId: string): Promise<void> {
  const ref = adminDb.collection(REHAB_WORKOUTS).doc(exerciseId);
  if (!(await ref.get()).exists) throw new WorkoutError('That exercise no longer exists.');
  await ref.delete();
}
