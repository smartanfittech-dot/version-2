/**
 * Firebase Storage maintenance for the exercise catalogue.
 *
 * Exercise images live at rehab_workouts/<name>.webp in the project's Storage
 * bucket, and are read through a download-token URL rather than by making the
 * bucket public.
 *
 * Replacing an image is not just an upload. Three things point at it:
 *
 *   1. Storage itself - the object bytes.
 *   2. /rehab_workouts/{id}.exercise_img - the catalogue's URL.
 *   3. /rehab_programs/{id}.exercises[].image - a COPY taken when the day was
 *      assigned, because a program is a record of what a patient was actually
 *      given and must not change when the catalogue is edited.
 *
 * Overwriting an object mints a new download token, so the old URL stops
 * working. (2) and (3) therefore have to be rewritten in the same pass, or
 * already-assigned days show broken images. `replace` does all of it.
 *
 * Usage:
 *   node scripts/storage.mjs list
 *   node scripts/storage.mjs replace <local-image> <storage-path> [--commit]
 *   node scripts/storage.mjs upload  <local-image> <storage-path>
 *   node scripts/storage.mjs delete  <storage-path> [--commit]
 *   node scripts/storage.mjs restore <storage-path> [--commit]
 *   node scripts/storage.mjs rename  <doc-id> "<new name>" [--commit]
 *   node scripts/storage.mjs assign  <local-image> <doc-id> <storage-path> [--commit]
 *   node scripts/storage.mjs pull    <storage-path> <local-file>
 *
 * `replace` and `delete` are dry runs unless --commit is passed, because this
 * runs against production data.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname } from 'node:path';
import sharp from 'sharp';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

/** Existing catalogue images are 1200px wide; match them. */
const WIDTH = 1200;
const QUALITY = 82;
const BACKUP_DIR = '.storage-backup';

/* .env is not loaded outside Next, so read it here. */
function loadEnv() {
  const text = readFileSync(new URL('../.env', import.meta.url), 'utf8');
  for (const line of text.split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
  }
}
loadEnv();

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    }),
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  });
}

const db = getFirestore();
const bucket = getStorage().bucket();

/** The download URL for an object, in the form the Firebase SDKs produce. */
const downloadUrl = (path, token) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(
    path
  )}?alt=media&token=${token}`;

/** The object path a download URL points at, or null if it is not one of ours. */
function pathOf(url) {
  const match = /\/o\/([^?]+)\?/.exec(url ?? '');
  return match ? decodeURIComponent(match[1]) : null;
}

async function list() {
  console.log(`Bucket: ${bucket.name}\n`);

  const [files] = await bucket.getFiles({ prefix: 'rehab_workouts/' });
  console.log(`Storage - rehab_workouts/ (${files.length} objects)`);
  for (const f of files) {
    console.log(`  ${f.name.padEnd(48)} ${(Number(f.metadata.size ?? 0) / 1024).toFixed(0)} KB`);
  }

  const snap = await db.collection('rehab_workouts').orderBy('exercise_name').get();
  console.log(`\nFirestore - rehab_workouts (${snap.size} documents)`);
  for (const doc of snap.docs) {
    const d = doc.data();
    console.log(`  [${doc.id}] ${d.exercise_name ?? ''} -> ${pathOf(d.exercise_img) ?? '(no image)'}`);
  }
}

/** Download an object to a local file. Read-only. */
async function pull(path, dest) {
  const [body] = await bucket.file(path).download();
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, body);
  console.log(`${path} -> ${dest}  (${(body.length / 1024).toFixed(0)} KB)`);
}

/** Save the object's current bytes before it is overwritten. */
async function backup(path) {
  const file = bucket.file(path);
  const [exists] = await file.exists();
  if (!exists) return null;

  const dest = `${BACKUP_DIR}/${path}`;
  mkdirSync(dirname(dest), { recursive: true });
  const [buf] = await file.download();
  writeFileSync(dest, buf);
  return dest;
}

/** Upload bytes under a fresh token. Every write mints a new token. */
async function putBytes(body, path) {

  const token = crypto.randomUUID();
  await bucket.file(path).save(body, {
    resumable: false,
    metadata: {
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000, immutable',
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });

  return { url: downloadUrl(path, token), bytes: body.length };
}

/** Convert to webp at the catalogue's size, then upload. */
async function put(source, path) {
  // Already-webp backups are uploaded as-is: re-encoding would lose quality
  // a second time for no gain.
  const body =
    extname(source).toLowerCase() === '.webp'
      ? readFileSync(source)
      : await sharp(source)
          .resize({ width: WIDTH, withoutEnlargement: true })
          .webp({ quality: QUALITY })
          .toBuffer();

  return putBytes(body, path);
}

/**
 * Point every reference at a new URL: the catalogue entry and the copies held
 * by already-assigned programs.
 */
async function repoint(path, url) {
  const [workouts, programs] = await Promise.all([
    db.collection('rehab_workouts').get(),
    db.collection('rehab_programs').get(),
  ]);

  for (const doc of workouts.docs) {
    if (pathOf(doc.data().exercise_img) !== path) continue;
    await doc.ref.update({ exercise_img: url });
    console.log(`  Updated rehab_workouts/${doc.id}.exercise_img`);
  }

  for (const doc of programs.docs) {
    const exercises = doc.data().exercises ?? [];
    if (!exercises.some((e) => pathOf(e.image) === path)) continue;
    await doc.ref.update({
      exercises: exercises.map((e) => (pathOf(e.image) === path ? { ...e, image: url } : e)),
    });
    console.log(`  Updated rehab_programs/${doc.id}`);
  }
}

async function replace(source, path, commit) {
  if (!extname(source)) throw new Error('Pass a local image file.');
  console.log(`${basename(source)}  ->  ${path}${commit ? '' : '   (dry run)'}\n`);

  // Which documents point at this object, before anything changes.
  const [workouts, programs] = await Promise.all([
    db.collection('rehab_workouts').get(),
    db.collection('rehab_programs').get(),
  ]);

  const catalogueHits = workouts.docs.filter((d) => pathOf(d.data().exercise_img) === path);
  const programHits = programs.docs.filter((d) =>
    (d.data().exercises ?? []).some((e) => pathOf(e.image) === path)
  );

  console.log('  Catalogue entries using it:');
  for (const d of catalogueHits) console.log(`    [${d.id}] ${d.data().exercise_name}`);
  if (!catalogueHits.length) console.log('    (none)');

  console.log('  Assigned programs holding a copy of the URL:');
  for (const d of programHits) console.log(`    ${d.id}`);
  if (!programHits.length) console.log('    (none)');

  if (!commit) {
    console.log('\n  Nothing written. Re-run with --commit to apply.');
    return;
  }

  const saved = await backup(path);
  console.log(`\n  Backed up previous bytes to ${saved ?? '(object did not exist)'}`);

  const { url, bytes } = await put(source, path);
  console.log(`  Uploaded ${(bytes / 1024).toFixed(0)} KB webp (overwrites the old object)`);

  await repoint(path, url);
  console.log(`\n  ${url}`);
}

/**
 * Give one catalogue entry a new image, at a path of its own.
 *
 * Unlike `replace`, which follows the old URL, this follows the exercise id -
 * the right handle when the storage path itself is changing, or when the old
 * object has already been deleted and its URL no longer resolves.
 */
async function assign(source, docId, path, commit) {
  const ref = db.collection('rehab_workouts').doc(docId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error(`No rehab_workouts/${docId}`);

  const name = snap.data().exercise_name ?? '';
  const wasAt = pathOf(snap.data().exercise_img) ?? '(none)';
  console.log(`[${docId}] "${name}"${commit ? '' : '   (dry run)'}`);
  console.log(`  ${wasAt}  ->  ${path}`);

  const programs = await db.collection('rehab_programs').get();
  const hits = programs.docs.filter((d) =>
    (d.data().exercises ?? []).some((e) => e.exerciseId === docId)
  );
  console.log(`  Programs holding a copy: ${hits.length ? hits.map((d) => d.id).join(', ') : '(none)'}`);

  if (!commit) return console.log('\n  Nothing written. --commit to apply.');

  const { url, bytes } = await put(source, path);
  console.log(`\n  Uploaded ${(bytes / 1024).toFixed(0)} KB webp -> ${path}`);

  await ref.update({ exercise_img: url });
  console.log(`  Updated rehab_workouts/${docId}.exercise_img`);

  for (const doc of hits) {
    await doc.ref.update({
      exercises: (doc.data().exercises ?? []).map((e) =>
        e.exerciseId === docId ? { ...e, image: url } : e
      ),
    });
    console.log(`  Updated rehab_programs/${doc.id}`);
  }

  console.log(`\n  ${url}`);
}

/** Put a backed-up image back, undoing a replace. */
async function restore(path, commit) {
  const source = `${BACKUP_DIR}/${path}`;
  const body = readFileSync(source);

  if (!commit) {
    console.log(`Would restore ${source} (${(body.length / 1024).toFixed(0)} KB) -> ${path}`);
    console.log('  --commit to apply.');
    return;
  }

  const { url } = await putBytes(body, path);
  console.log(`Restored ${source} -> gs://${bucket.name}/${path}`);
  await repoint(path, url);
  console.log(`\n  ${url}`);
}

/**
 * Correct an exercise's name. Programs keep their own copy of the name for the
 * same reason they keep the image, but a name that was simply wrong should be
 * corrected everywhere rather than preserved as history.
 */
async function rename(docId, name, commit) {
  const ref = db.collection('rehab_workouts').doc(docId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error(`No rehab_workouts/${docId}`);

  const was = snap.data().exercise_name ?? '';
  console.log(`[${docId}] "${was}"  ->  "${name}"${commit ? '' : '   (dry run)'}`);

  const programs = await db.collection('rehab_programs').get();
  const hits = programs.docs.filter((d) =>
    (d.data().exercises ?? []).some((e) => e.exerciseId === docId)
  );
  console.log(`  Programs holding a copy of the name: ${hits.length ? hits.map((d) => d.id).join(', ') : '(none)'}`);

  if (!commit) return console.log('\n  Nothing written. --commit to apply.');

  await ref.update({ exercise_name: name });
  console.log(`  Updated rehab_workouts/${docId}.exercise_name`);

  for (const doc of hits) {
    await doc.ref.update({
      exercises: (doc.data().exercises ?? []).map((e) =>
        e.exerciseId === docId ? { ...e, name } : e
      ),
    });
    console.log(`  Updated rehab_programs/${doc.id}`);
  }
}

async function remove(path, commit) {
  const file = bucket.file(path);
  const [exists] = await file.exists();
  if (!exists) return console.log(`Not found, nothing to delete: ${path}`);

  if (!commit) return console.log(`Would delete gs://${bucket.name}/${path} (--commit to apply)`);

  const saved = await backup(path);
  await file.delete();
  console.log(`Deleted gs://${bucket.name}/${path}  (backup: ${saved})`);
}

const argv = process.argv.slice(2);
const commit = argv.includes('--commit');
const [command, ...args] = argv.filter((a) => a !== '--commit');

if (command === 'list') await list();
else if (command === 'replace') await replace(args[0], args[1], commit);
else if (command === 'upload') console.log((await put(args[0], args[1])).url);
else if (command === 'delete') await remove(args[0], commit);
else if (command === 'restore') await restore(args[0], commit);
else if (command === 'rename') await rename(args[0], args[1], commit);
else if (command === 'assign') await assign(args[0], args[1], args[2], commit);
else if (command === 'pull') await pull(args[0], args[1]);
else {
  console.log(
    'Usage: node scripts/storage.mjs list | replace <file> <path> | restore <path> | ' +
      'rename <doc-id> "<name>" | delete <path>   (writes need --commit)'
  );
  process.exit(1);
}
