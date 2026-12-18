/**
 * Upload exercise images to Firebase Storage.
 *
 *   npm run upload:images -- "/path/to/images"
 *
 * Each image is resized to 1200px wide and converted to WebP before upload.
 * The originals are photographic PNGs of several megabytes each; patients open
 * these on mobile data, so shipping them untouched would be careless. The
 * source files are never modified.
 *
 * Objects are written to rehab_workouts/<slug>.webp with a download token, the
 * same scheme the patient app already uses for session videos and faces, so
 * the URL works without a signed request.
 */

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { getStorage } from 'firebase-admin/storage';
import './lib/firebaseAdmin.mjs';

const MAX_WIDTH = 1200;
const PREFIX = 'rehab_workouts';
const IMAGE_TYPES = new Set(['.png', '.jpg', '.jpeg', '.webp']);

const dir = process.argv[2];
if (!dir || !fs.existsSync(dir)) {
  console.error('Usage: npm run upload:images -- "/path/to/images"');
  process.exit(1);
}

/** A filename becomes a stable, URL-safe object name. */
const slugify = (file) =>
  path
    .basename(file, path.extname(file))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const bucket = getStorage().bucket(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);

const files = fs
  .readdirSync(dir)
  .filter((f) => IMAGE_TYPES.has(path.extname(f).toLowerCase()))
  .sort();

if (!files.length) {
  console.error(`No images found in ${dir}`);
  process.exit(1);
}

console.log(`\n  Uploading ${files.length} image(s) to ${bucket.name}\n`);

const results = [];
let before = 0;
let after = 0;

for (const file of files) {
  const source = path.join(dir, file);
  const slug = slugify(file);
  const objectName = `${PREFIX}/${slug}.webp`;

  before += fs.statSync(source).size;

  const body = await sharp(source)
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  after += body.length;

  // Firebase serves an object publicly when it carries a download token; this
  // is the same URL shape the mobile app produces.
  const token = randomUUID();

  await bucket.file(objectName).save(body, {
    contentType: 'image/webp',
    metadata: {
      cacheControl: 'public, max-age=31536000, immutable',
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });

  const url =
    `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/` +
    `${encodeURIComponent(objectName)}?alt=media&token=${token}`;

  results.push({ slug, url });
  console.log(`  ${slug.padEnd(30)} ${(body.length / 1024).toFixed(0).padStart(5)}KB`);
}

console.log(
  `\n  ${(before / 1024 / 1024).toFixed(1)}MB of source -> ${(after / 1024 / 1024).toFixed(2)}MB uploaded\n`
);
console.log('  URLs (paste into an exercise’s Image field):\n');
for (const r of results) console.log(`  ${r.slug}\n    ${r.url}\n`);
