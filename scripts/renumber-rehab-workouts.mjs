/**
 * One-off: move the exercises just added with slug ids (ankle-pumps, ...)
 * into the plain sequential id scheme the /rehab_workouts catalogue already
 * uses (1, 2, 3, ... 10), continuing after the current highest number, and
 * add the remaining batch of images under the next numbers after that.
 *
 *   node scripts/renumber-rehab-workouts.mjs "/path/to/remaining/images"
 *
 * Renumbering keeps the already-uploaded image (exercise_img URL unchanged)
 * and just moves the Firestore doc to a numeric id - create-then-delete,
 * same as updateWorkout() does when an id changes.
 */

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import './lib/firebaseAdmin.mjs';

const PREFIX = 'rehab_workouts';
const MAX_WIDTH = 1200;
const IMAGE_TYPES = new Set(['.png', '.jpg', '.jpeg', '.webp']);

const remainingDir = process.argv[2];

const db = getFirestore();
const bucket = getStorage().bucket(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);

const slugify = (file) =>
  path.basename(file, path.extname(file)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const METADATA = {
  'anatomy-avatar-cross-body-toe-touch-stretch': { name: 'Cross-Body Toe Touch Stretch', muscle: 'Hamstring', position: 'standing' },
  'bb-back-squat': { name: 'Barbell Back Squat', muscle: 'Hip', position: 'standing' },
  'bb-single-leg-deadlift': { name: 'Barbell Single Leg Deadlift', muscle: 'Hip', position: 'standing' },
  'bw-lateral-lunge-exercise-guide': { name: 'Bodyweight Lateral Lunge', muscle: 'Hip', position: 'standing' },
  'bodyweight-squat-exercise-guide': { name: 'Bodyweight Squat', muscle: 'Knee', position: 'standing' },
  'db-push-press-dip-to-press': { name: 'Dumbbell Push Press (Dip to Press)', muscle: 'Shoulder', position: 'standing' },
  'db-seated-arnold-press': { name: 'Dumbbell Seated Arnold Press', muscle: 'Shoulder', position: 'sitting' },
  'kettlebell-good-morning-start-and-hinge': { name: 'Kettlebell Good Morning', muscle: 'Hamstring', position: 'standing' },
  'opposite-hand-standing-toe-touch': { name: 'Opposite-Hand Standing Toe Touch', muscle: 'Spine', position: 'standing' },
  'russian-twist-with-ball-illustration': { name: 'Russian Twist with Ball', muscle: 'Core', position: 'sitting' },
  'seated-arnold-press-guide': { name: 'Seated Arnold Press', muscle: 'Shoulder', position: 'sitting' },
  'standing-arnold-press-mid-rotation': { name: 'Standing Arnold Press (Mid-Rotation)', muscle: 'Shoulder', position: 'standing' },
  'standing-alternating-dumbbell-arnold-press': { name: 'Standing Alternating Dumbbell Arnold Press', muscle: 'Shoulder', position: 'standing' },
};

const snap = await db.collection(PREFIX).get();
const docs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));

let nextId = Math.max(0, ...docs.map((d) => (/^\d+$/.test(d.id) ? Number(d.id) : 0))) + 1;

// Step 1: renumber the non-numeric (slug) docs, in a stable order.
const toRenumber = docs.filter((d) => !/^\d+$/.test(d.id)).sort((a, b) => a.id.localeCompare(b.id));

console.log(`\n  Renumbering ${toRenumber.length} exercise(s), starting at ${nextId}\n`);

for (const d of toRenumber) {
  const id = String(nextId++);
  await db.collection(PREFIX).doc(id).set({ ...d.data, exercise_id: id });
  await db.collection(PREFIX).doc(d.id).delete();
  console.log(`  ${d.id.padEnd(44)} -> ${id}  (${d.data.exercise_name})`);
}

// Step 2: add the remaining batch of images, if a directory was given.
if (remainingDir) {
  if (!fs.existsSync(remainingDir)) {
    console.error(`\nDirectory not found: ${remainingDir}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(remainingDir)
    .filter((f) => IMAGE_TYPES.has(path.extname(f).toLowerCase()))
    .sort();

  console.log(`\n  Adding ${files.length} more exercise(s), starting at ${nextId}\n`);

  for (const file of files) {
    const source = path.join(remainingDir, file);
    const slug = slugify(file);
    const meta = METADATA[slug] ?? { name: slug, muscle: '', position: '' };
    const id = String(nextId++);
    const objectName = `${PREFIX}/${slug}.webp`;

    const body = await sharp(source).resize({ width: MAX_WIDTH, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    const token = randomUUID();

    await bucket.file(objectName).save(body, {
      contentType: 'image/webp',
      metadata: { cacheControl: 'public, max-age=31536000, immutable', metadata: { firebaseStorageDownloadTokens: token } },
    });

    const exercise_img =
      `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(objectName)}?alt=media&token=${token}`;

    await db.collection(PREFIX).doc(id).set({
      exercise_id: id,
      exercise_name: meta.name,
      muscle_position: meta.muscle,
      secondary_muscle: '',
      position: meta.position,
      exercise_img,
      condition: meta.condition ?? '',
    });

    console.log(`  ${id.padEnd(4)} -> ${meta.name}`);
  }
}

console.log(`\n  Done. Next free id: ${nextId}.\n`);
