/**
 * Add/replace one exercise in /rehab_workouts under a specific hand-chosen
 * doc id.
 *
 *   node scripts/add-single-exercise.mjs <id> <image-path> <name> <muscle> <position> [condition]
 */

import { randomUUID } from 'node:crypto';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import sharp from 'sharp';
import path from 'node:path';
import './lib/firebaseAdmin.mjs';

const [, , id, imagePath, name, muscle, position, condition = ''] = process.argv;
if (!id || !imagePath || !name) {
  console.error('Usage: node scripts/add-single-exercise.mjs <id> <image-path> <name> <muscle> <position> [condition]');
  process.exit(1);
}

const PREFIX = 'rehab_workouts';
const db = getFirestore();
const bucket = getStorage().bucket(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);

const slug = path.basename(imagePath, path.extname(imagePath)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const objectName = `${PREFIX}/${slug}.webp`;

const body = await sharp(imagePath).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
const token = randomUUID();

await bucket.file(objectName).save(body, {
  contentType: 'image/webp',
  metadata: { cacheControl: 'public, max-age=31536000, immutable', metadata: { firebaseStorageDownloadTokens: token } },
});

const exercise_img = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(objectName)}?alt=media&token=${token}`;

await db.collection(PREFIX).doc(id).set({
  exercise_id: id,
  exercise_name: name,
  muscle_position: muscle,
  secondary_muscle: '',
  position,
  exercise_img,
  condition,
});

console.log(`\n  ${id} -> ${name} (${exercise_img})\n`);
