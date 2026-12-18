/**
 * Add exercises to the LEGACY /rehab_workouts catalogue - the collection the
 * admin dashboard's "Rehab Workouts" page (src/app/dashboard/admin/rehab-
 * workouts) reads via src/lib/rehab/workouts.ts. This is a different
 * collection from /phase1_rehab_workouts (the physio "Reminder" library).
 *
 *   npm run add:legacy-exercises -- "/path/to/images"
 *
 * Each image becomes one exercise: filename -> slug (object name + doc id),
 * resized to 1200px wide WebP, uploaded to rehab_workouts/<slug>.webp with a
 * download token (same convention as upload-workout-images.mjs), and a
 * document written to the rehab_workouts Firestore collection matching the
 * schema in src/lib/rehab/workouts.ts (exercise_name, muscle_position,
 * secondary_muscle, position, exercise_img, condition).
 *
 * Refuses to overwrite an existing exercise id, same as the app's own
 * createWorkout() - re-running with the same images is a no-op after the
 * first run.
 */

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import './lib/firebaseAdmin.mjs';

const MAX_WIDTH = 1200;
const PREFIX = 'rehab_workouts';
const IMAGE_TYPES = new Set(['.png', '.jpg', '.jpeg', '.webp']);

const dir = process.argv[2];
if (!dir || !fs.existsSync(dir)) {
  console.error('Usage: npm run add:legacy-exercises -- "/path/to/images"');
  process.exit(1);
}

const slugify = (file) =>
  path
    .basename(file, path.extname(file))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const titleCase = (slug) =>
  slug
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

// name / muscle / position metadata for the known filenames; anything else
// still gets added with a title-cased name and blank muscle/position.
const METADATA = {
  'ankle-pumps': { name: 'Ankle Pumps', muscle: 'Ankle', position: 'lying', condition: 'Ankle sprain' },
  'bw-squats': { name: 'Bodyweight Squats', muscle: 'Knee', position: 'standing' },
  'childs-pose-with-foam-roller': { name: "Child's Pose with Foam Roller", muscle: 'Spine', position: 'lying' },
  'glute-bridge': { name: 'Glute Bridge', muscle: 'Hip', position: 'lying', condition: 'Low back pain' },
  'hamstring-curls': { name: 'Hamstring Curls', muscle: 'Hamstring', position: 'lying', condition: 'Hamstring strain' },
  heelslides: { name: 'Heel Slides', muscle: 'Knee', position: 'lying', condition: 'Knee osteoarthritis' },
  highsittingkneebent: { name: 'High Sitting Knee Bend', muscle: 'Knee', position: 'sitting' },
  'isometric-concentration': { name: 'Isometric Quad Set', muscle: 'Knee', position: 'sitting' },
  lunges: { name: 'Lunges', muscle: 'Hip', position: 'standing' },
  'mini-squats': { name: 'Mini Squats', muscle: 'Knee', position: 'standing', condition: 'Knee osteoarthritis' },
  pronelegcurls: { name: 'Prone Leg Curls', muscle: 'Hamstring', position: 'lying' },
  pronestraightlegraise: { name: 'Prone Straight Leg Raise', muscle: 'Hip', position: 'lying' },
  sidelyinglegraise: { name: 'Side-Lying Leg Raise', muscle: 'Hip', position: 'lying' },
  'single-leg-balance': { name: 'Single Leg Balance', muscle: 'Ankle', position: 'standing' },
  singlelegraise: { name: 'Single Leg Raise', muscle: 'Hip', position: 'lying' },
  'standing-hip-mobility-stretch': { name: 'Standing Hip Mobility Stretch', muscle: 'Hip', position: 'standing' },
  straightlegraise: { name: 'Straight Leg Raise', muscle: 'Knee', position: 'lying' },
  'thoracic-spine-foam-roller': { name: 'Thoracic Spine Foam Roller', muscle: 'Thoracic Spine', position: 'lying' },
  vastersmedicallegraise: { name: 'Vastus Medialis Leg Raise', muscle: 'Knee', position: 'sitting' },
  'weight-shifts': { name: 'Weight Shifts', muscle: 'Ankle', position: 'standing' },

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

const bucket = getStorage().bucket(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);
const db = getFirestore();

const files = fs
  .readdirSync(dir)
  .filter((f) => IMAGE_TYPES.has(path.extname(f).toLowerCase()))
  .sort();

if (!files.length) {
  console.error(`No images found in ${dir}`);
  process.exit(1);
}

console.log(`\n  Adding ${files.length} exercise(s) to ${PREFIX} (${bucket.name})\n`);

for (const file of files) {
  const source = path.join(dir, file);
  const slug = slugify(file);
  const objectName = `${PREFIX}/${slug}.webp`;
  const meta = METADATA[slug] ?? { name: titleCase(slug), muscle: '', position: '' };

  const ref = db.collection(PREFIX).doc(slug);
  if ((await ref.get()).exists) {
    console.log(`  ${slug.padEnd(44)} -> already exists, skipped`);
    continue;
  }

  const body = await sharp(source)
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  const token = randomUUID();

  await bucket.file(objectName).save(body, {
    contentType: 'image/webp',
    metadata: {
      cacheControl: 'public, max-age=31536000, immutable',
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });

  const exercise_img =
    `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/` +
    `${encodeURIComponent(objectName)}?alt=media&token=${token}`;

  await ref.set({
    exercise_id: slug,
    exercise_name: meta.name,
    muscle_position: meta.muscle,
    secondary_muscle: '',
    position: meta.position,
    exercise_img,
    condition: meta.condition ?? '',
  });

  console.log(`  ${slug.padEnd(44)} -> ${meta.name}`);
}

console.log(`\n  Done. Processed ${files.length} image(s) into /${PREFIX}.\n`);
