'use server';

/**
 * Server actions for the rehab exercise library.
 *
 * Physiotherapists and admins both author the catalogue. Every action
 * re-checks the role rather than trusting the page that rendered the button,
 * because a server action is reachable on its own.
 */

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireReminderEditor } from '@/lib/physios/access';
import { adminBucket } from '@/lib/firebase/admin';
import {
  createWorkout,
  deleteWorkout,
  peekNextExerciseId,
  updateWorkout,
  WorkoutError,
  type WorkoutDraft,
} from '@/lib/phase1/workouts';

export interface WorkoutActionState {
  ok: boolean;
  message: string;
}

export interface UploadState extends WorkoutActionState {
  /** The public download URL, stored on the exercise as `exercise_img` or `exercise_video`. */
  url?: string;
}

/** Both roles read the catalogue, so both routes are refreshed after a change. */
function revalidateWorkouts() {
  revalidatePath('/dashboard/physio/reminder', 'layout');
}

function toState(error: unknown, fallback: string): WorkoutActionState {
  if (error instanceof WorkoutError) return { ok: false, message: error.message };
  console.error(`[rehab] ${fallback}`, error);
  return { ok: false, message: fallback };
}

/**
 * What `createWorkoutAction` would assign this exercise as its id, for the
 * Add Exercise form to show while the physio is still filling it in. Not
 * reserved - the id can still shift if someone else adds to the same
 * condition first; `createWorkout` computes the real one at submit time.
 */
export async function previewExerciseIdAction(condition: string): Promise<{ ok: boolean; exerciseId: string }> {
  await requireReminderEditor();

  try {
    return { ok: true, exerciseId: await peekNextExerciseId(condition) };
  } catch (error) {
    console.error('[rehab] could not preview the next exercise id', error);
    return { ok: false, exerciseId: '' };
  }
}

export async function createWorkoutAction(draft: WorkoutDraft): Promise<WorkoutActionState> {
  await requireReminderEditor();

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
  await requireReminderEditor();

  try {
    await updateWorkout(originalId, draft);
    revalidateWorkouts();
    return { ok: true, message: `${draft.name.trim()} updated.` };
  } catch (error) {
    return toState(error, 'Could not save those changes. Please try again.');
  }
}

export async function deleteWorkoutAction(exerciseId: string): Promise<WorkoutActionState> {
  await requireReminderEditor();

  try {
    await deleteWorkout(exerciseId);
    revalidateWorkouts();
    return { ok: true, message: 'Exercise removed.' };
  } catch (error) {
    return toState(error, 'Could not remove that exercise. Please try again.');
  }
}

const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/avif': 'avif',
};
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * Upload an exercise image to Storage under rehab_workouts/ and return its
 * download URL. The object carries a download token, which is how Firebase
 * serves it publicly - the same shape the upload script wrote.
 */
export async function uploadExerciseImageAction(form: FormData): Promise<UploadState> {
  await requireReminderEditor();

  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: 'Choose an image to upload.' };
  const ext = IMAGE_TYPES[file.type];
  if (!ext) return { ok: false, message: 'Upload a JPG, PNG, WebP, GIF, SVG, BMP, TIFF or AVIF image.' };
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, message: 'The image must be 5 MB or smaller.' };

  try {
    const bucket = adminBucket();
    const objectName = `phase1_rehab_workouts/${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
    const token = randomUUID();
    await bucket.file(objectName).save(Buffer.from(await file.arrayBuffer()), {
      contentType: file.type,
      resumable: false,
      metadata: { metadata: { firebaseStorageDownloadTokens: token } },
    });
    const url =
      `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/` +
      `${encodeURIComponent(objectName)}?alt=media&token=${token}`;
    return { ok: true, message: 'Image uploaded.', url };
  } catch (error) {
    console.error('[rehab] image upload failed', error);
    return { ok: false, message: 'Could not upload that image. Check the Storage bucket setting and try again.' };
  }
}

const VIDEO_TYPES: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

/** Upload an exercise demo video to Storage, same shape as the image upload. */
export async function uploadExerciseVideoAction(form: FormData): Promise<UploadState> {
  await requireReminderEditor();

  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: 'Choose a video to upload.' };
  const ext = VIDEO_TYPES[file.type];
  if (!ext) return { ok: false, message: 'Upload an MP4, WebM or MOV video.' };
  if (file.size > MAX_VIDEO_BYTES) return { ok: false, message: 'The video must be 50 MB or smaller.' };

  try {
    const bucket = adminBucket();
    const objectName = `phase1_rehab_workouts/${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
    const token = randomUUID();
    await bucket.file(objectName).save(Buffer.from(await file.arrayBuffer()), {
      contentType: file.type,
      resumable: false,
      metadata: { metadata: { firebaseStorageDownloadTokens: token } },
    });
    const url =
      `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/` +
      `${encodeURIComponent(objectName)}?alt=media&token=${token}`;
    return { ok: true, message: 'Video uploaded.', url };
  } catch (error) {
    console.error('[rehab] video upload failed', error);
    return { ok: false, message: 'Could not upload that video. Check the Storage bucket setting and try again.' };
  }
}
