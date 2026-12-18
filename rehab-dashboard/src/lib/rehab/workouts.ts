/**
 * Smartan Rehab - Rehab workouts
 *
 * The exercise catalogue, authored by doctors and stored in /rehab_workouts.
 *
 * The document id IS the exercise id, matching how /doctors and /physios are
 * keyed by uid: one identifier, so the id field and the document can never
 * disagree. It is supplied by hand rather than generated, because these ids
 * are referenced by programs and by the patient app.
 */

import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { POSITIONS } from './positions';
import { CONDITIONS } from './conditions';

export const REHAB_WORKOUTS = 'rehab_workouts';

export class WorkoutError extends Error {}

export interface Workout {
  /** The document id. */
  exerciseId: string;
  name: string;
  muscle: string;
  /** The secondary muscle this exercise also works. Empty when it has not been set. */
  secondaryMuscle: string;
  /** Standing, sitting or lying. Empty when it has not been set. */
  position: string;
  image: string;
  /** The injury / condition this exercise treats. Empty when it has not been set. */
  condition: string;
}

export interface WorkoutDraft {
  exerciseId: string;
  name: string;
  muscle: string;
  secondaryMuscle: string;
  position: string;
  image: string;
  condition: string;
}

/**
 * A document id cannot contain a slash, and "." / ".." are reserved path
 * segments. Checked here so a bad id gives a clear message instead of an
 * obscure failure inside the SDK.
 */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function clean(draft: WorkoutDraft) {
  const exerciseId = draft.exerciseId.trim();
  const name = draft.name.trim();

  if (!exerciseId) throw new WorkoutError('Enter an exercise ID.');
  if (!ID_PATTERN.test(exerciseId)) {
    throw new WorkoutError('An exercise ID may use letters, numbers, hyphens and underscores only.');
  }
  if (!name) throw new WorkoutError('Enter the exercise name.');

  // Blank is allowed - exercises added before this field existed have none -
  // but an unrecognised value is a mistake worth catching.
  const position = draft.position.trim().toLowerCase();
  if (position && !(POSITIONS as readonly string[]).includes(position)) {
    throw new WorkoutError(`Position must be one of: ${POSITIONS.join(', ')}.`);
  }

  // A condition from the fixed list is stored as its slug, same as always;
  // anything else is a custom one typed by hand, stored as written since
  // there's no slug for it to look a label up from - it IS the label.
  const rawCondition = draft.condition.trim();
  const condition = (CONDITIONS as readonly string[]).includes(rawCondition.toLowerCase())
    ? rawCondition.toLowerCase()
    : rawCondition;

  return {
    exerciseId,
    exercise_name: name,
    muscle_position: draft.muscle.trim(),
    secondary_muscle: draft.secondaryMuscle.trim(),
    position,
    exercise_img: draft.image.trim(),
    condition,
  };
}

export async function listWorkouts(): Promise<Workout[]> {
  const snap = await adminDb.collection(REHAB_WORKOUTS).get();

  return snap.docs
    .map((doc) => {
      const d = doc.data();
      return {
        exerciseId: doc.id,
        name: String(d.exercise_name ?? ''),
        muscle: String(d.muscle_position ?? ''),
        secondaryMuscle: String(d.secondary_muscle ?? ''),
        position: String(d.position ?? ''),
        image: String(d.exercise_img ?? ''),
        condition: String(d.condition ?? ''),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Create a workout. Refuses an id that is already taken, never overwrites. */
export async function createWorkout(draft: WorkoutDraft): Promise<void> {
  const { exerciseId, ...fields } = clean(draft);

  const ref = adminDb.collection(REHAB_WORKOUTS).doc(exerciseId);
  if ((await ref.get()).exists) {
    throw new WorkoutError(`Exercise ID "${exerciseId}" is already in use.`);
  }

  // The id is stored in the document too, so exports and the patient app can
  // read it without carrying the document path around.
  await ref.set({ exercise_id: exerciseId, ...fields });
}

/**
 * Update a workout. Changing the id moves the document, done as
 * create-then-delete so nothing ever reads a half-written record.
 */
export async function updateWorkout(originalId: string, draft: WorkoutDraft): Promise<void> {
  const { exerciseId, ...fields } = clean(draft);

  const original = adminDb.collection(REHAB_WORKOUTS).doc(originalId);
  if (!(await original.get()).exists) throw new WorkoutError('That exercise no longer exists.');

  if (exerciseId === originalId) {
    await original.set({ exercise_id: exerciseId, ...fields }, { merge: true });
    return;
  }

  const target = adminDb.collection(REHAB_WORKOUTS).doc(exerciseId);
  if ((await target.get()).exists) {
    throw new WorkoutError(`Exercise ID "${exerciseId}" is already in use.`);
  }

  await target.set({ exercise_id: exerciseId, ...fields });
  await original.delete();
}

export async function deleteWorkout(exerciseId: string): Promise<void> {
  const ref = adminDb.collection(REHAB_WORKOUTS).doc(exerciseId);
  if (!(await ref.get()).exists) throw new WorkoutError('That exercise no longer exists.');
  await ref.delete();
}
