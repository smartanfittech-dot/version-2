/**
 * Bulk-add exercises to the phase 1 rehab workout library (testing project).
 *
 *   npm run add:exercises -- "/path/to/images"
 *
 * Each image file becomes one exercise: the filename is slugified into a
 * stable id/object name, resized to 1200px wide and converted to WebP (same
 * treatment as upload-workout-images.mjs), uploaded to
 * phase1_rehab_workouts/<slug>.webp with a download token, and a matching
 * document is written to the phase1_rehab_workouts Firestore collection.
 *
 * Name/category/position metadata for known filenames is filled in below;
 * anything not in METADATA still gets uploaded with a best-effort title-cased
 * name and blank category/position, so nothing is silently skipped.
 *
 * Safe to re-run: re-uploads the image (new token) and overwrites the
 * document fields for the same slug, same as seed-phase1-library.mjs does
 * for its own ids.
 */

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import './lib/firebaseAdmin.mjs';

const MAX_WIDTH = 1200;
const PREFIX = 'phase1_rehab_workouts';
const IMAGE_TYPES = new Set(['.png', '.jpg', '.jpeg', '.webp']);

const dir = process.argv[2];
if (!dir || !fs.existsSync(dir)) {
  console.error('Usage: npm run add:exercises -- "/path/to/images"');
  process.exit(1);
}

/** A filename becomes a stable, URL-safe object name / document id. */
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

// Filled in by hand for the known filenames; anything else falls back to a
// title-cased name with blank category/position rather than being skipped.
const METADATA = {
  'ankle-pumps': { name: 'Ankle Pumps', muscle: 'Ankle', position: 'lying', positionDetail: 'Lying or seated', category: 'Mobility', condition: 'Ankle sprain' },
  'bw-squats': { name: 'Bodyweight Squats', muscle: 'Knee', position: 'standing', positionDetail: 'Standing', category: 'Strength' },
  'childs-pose-with-foam-roller': { name: "Child's Pose with Foam Roller", muscle: 'Spine', position: 'lying', positionDetail: 'Kneeling', category: 'Mobility' },
  'glute-bridge': { name: 'Glute Bridge', muscle: 'Hip', position: 'lying', positionDetail: 'Lying supine', category: 'Strength', condition: 'Low back pain' },
  'hamstring-curls': { name: 'Hamstring Curls', muscle: 'Hamstring', position: 'lying', positionDetail: 'Prone', category: 'Strength', condition: 'Hamstring strain' },
  heelslides: { name: 'Heel Slides', muscle: 'Knee', position: 'lying', positionDetail: 'Lying supine', category: 'Mobility', condition: 'Knee osteoarthritis' },
  highsittingkneebent: { name: 'High Sitting Knee Bend', muscle: 'Knee', position: 'sitting', positionDetail: 'Seated', category: 'Mobility' },
  'isometric-concentration': { name: 'Isometric Quad Set', muscle: 'Knee', position: 'sitting', positionDetail: 'Seated', category: 'Strength (isometric)' },
  lunges: { name: 'Lunges', muscle: 'Hip', position: 'standing', positionDetail: 'Standing', category: 'Strength' },
  'mini-squats': { name: 'Mini Squats', muscle: 'Knee', position: 'standing', positionDetail: 'Standing', category: 'Strength', condition: 'Knee osteoarthritis' },
  pronelegcurls: { name: 'Prone Leg Curls', muscle: 'Hamstring', position: 'lying', positionDetail: 'Prone', category: 'Strength' },
  pronestraightlegraise: { name: 'Prone Straight Leg Raise', muscle: 'Hip', position: 'lying', positionDetail: 'Prone', category: 'Strength' },
  sidelyinglegraise: { name: 'Side-Lying Leg Raise', muscle: 'Hip', position: 'lying', positionDetail: 'Side-lying', category: 'Strength' },
  'single-leg-balance': { name: 'Single Leg Balance', muscle: 'Ankle', position: 'standing', positionDetail: 'Standing', category: 'Balance' },
  singlelegraise: { name: 'Single Leg Raise', muscle: 'Hip', position: 'lying', positionDetail: 'Lying supine', category: 'Strength' },
  'standing-hip-mobility-stretch': { name: 'Standing Hip Mobility Stretch', muscle: 'Hip', position: 'standing', positionDetail: 'Standing', category: 'Mobility' },
  straightlegraise: { name: 'Straight Leg Raise', muscle: 'Knee', position: 'lying', positionDetail: 'Lying supine', category: 'Strength' },
  'thoracic-spine-foam-roller': { name: 'Thoracic Spine Foam Roller', muscle: 'Thoracic Spine', position: 'lying', positionDetail: 'Lying supine', category: 'Mobility' },
  vastersmedicallegraise: { name: 'Vastus Medialis Leg Raise', muscle: 'Knee', position: 'sitting', positionDetail: 'Seated', category: 'Strength' },
  'weight-shifts': { name: 'Weight Shifts', muscle: 'Ankle', position: 'standing', positionDetail: 'Standing', category: 'Balance' },

  'anatomy-avatar-cross-body-toe-touch-stretch': { name: 'Cross-Body Toe Touch Stretch', muscle: 'Hamstring', position: 'standing', positionDetail: 'Standing', category: 'Mobility' },
  'bb-back-squat': { name: 'Barbell Back Squat', muscle: 'Hip', position: 'standing', positionDetail: 'Standing', category: 'Strength' },
  'bb-single-leg-deadlift': { name: 'Barbell Single Leg Deadlift', muscle: 'Hip', position: 'standing', positionDetail: 'Standing', category: 'Strength' },
  'bw-lateral-lunge-exercise-guide': { name: 'Bodyweight Lateral Lunge', muscle: 'Hip', position: 'standing', positionDetail: 'Standing', category: 'Strength' },
  'bodyweight-squat-exercise-guide': { name: 'Bodyweight Squat', muscle: 'Knee', position: 'standing', positionDetail: 'Standing', category: 'Strength' },
  'db-push-press-dip-to-press': { name: 'Dumbbell Push Press (Dip to Press)', muscle: 'Shoulder', position: 'standing', positionDetail: 'Standing', category: 'Strength' },
  'db-seated-arnold-press': { name: 'Dumbbell Seated Arnold Press', muscle: 'Shoulder', position: 'sitting', positionDetail: 'Seated', category: 'Strength' },
  'kettlebell-good-morning-start-and-hinge': { name: 'Kettlebell Good Morning', muscle: 'Hamstring', position: 'standing', positionDetail: 'Standing', category: 'Strength' },
  'opposite-hand-standing-toe-touch': { name: 'Opposite-Hand Standing Toe Touch', muscle: 'Spine', position: 'standing', positionDetail: 'Standing', category: 'Mobility' },
  'russian-twist-with-ball-illustration': { name: 'Russian Twist with Ball', muscle: 'Core', position: 'sitting', positionDetail: 'Seated', category: 'Strength' },
  'seated-arnold-press-guide': { name: 'Seated Arnold Press', muscle: 'Shoulder', position: 'sitting', positionDetail: 'Seated', category: 'Strength' },
  'standing-arnold-press-mid-rotation': { name: 'Standing Arnold Press (Mid-Rotation)', muscle: 'Shoulder', position: 'standing', positionDetail: 'Standing', category: 'Strength' },
  'standing-alternating-dumbbell-arnold-press': { name: 'Standing Alternating Dumbbell Arnold Press', muscle: 'Shoulder', position: 'standing', positionDetail: 'Standing', category: 'Strength' },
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
  const meta = METADATA[slug] ?? { name: titleCase(slug), muscle: '', position: '', positionDetail: '', category: '' };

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

  await db.collection(PREFIX).doc(slug).set({
    exercise_id: slug,
    exercise_name: meta.name,
    muscle_position: meta.muscle,
    position: meta.position,
    position_detail: meta.positionDetail,
    condition: meta.condition ?? '',
    surgery: '',
    category: meta.category,
    dose: '',
    exercise_img,
    exercise_video: '',
  });

  console.log(`  ${slug.padEnd(32)} -> ${meta.name}`);
}

console.log(`\n  Done. ${files.length} exercises written to /${PREFIX}.\n`);
