/**
 * Copy production (smartan-rehabilitation) into the testing Firebase project
 * (smartan-rehabilitation-testing): Firestore, Auth users and Storage.
 *
 * Production is only ever READ. Every write goes to the testing project, and
 * the script refuses to run if both credentials point at the same project.
 *
 *   Source  - the service account in .env (FIREBASE_*), same as the app.
 *   Target  - a service-account key for the testing project, downloaded from
 *             Console > Project settings > Service accounts > Generate new key.
 *
 * Usage:
 *   node scripts/migrate-to-testing.mjs --target-key <path/to/testing-key.json> [--commit]
 *        [--only firestore,auth,storage]
 *
 * Or, with .env already pointing at testing, give the production key instead:
 *   node scripts/migrate-to-testing.mjs --source-key <path/to/production-key.json> [--commit]
 *        [--only auth]
 * Then .env is the target and never has to be switched to production.
 *
 * Without --commit it is a dry run: it counts what would be copied.
 *
 * Passwords: Firebase hashes passwords with a per-project scrypt key, so
 * hashes copied from production only work in testing if we import them with
 * production's hash parameters. Take them from Console (production) >
 * Authentication > Users > ⋮ > Password hash parameters, and set:
 *   PROD_HASH_KEY, PROD_HASH_SALT_SEPARATOR, PROD_HASH_ROUNDS, PROD_HASH_MEM_COST
 * If they are not set, users are imported without passwords (sign-in by
 * password then needs a reset in testing).
 *
 * Firestore documents hold Storage download URLs that name the production
 * bucket. Objects are copied with their download tokens, and any string that
 * contains the production bucket name is rewritten to the testing bucket, so
 * those URLs keep working against the testing copy.
 */

import { readFileSync } from 'node:fs';
import nextEnv from '@next/env';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, DocumentReference } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';

nextEnv.loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const COMMIT = args.includes('--commit');
const ONLY = new Set((flag('--only') ?? 'firestore,auth,storage').split(','));
const targetKeyPath = flag('--target-key');
const sourceKeyPath = flag('--source-key');
if (targetKeyPath && sourceKeyPath) {
  console.error('Pass --target-key or --source-key, not both: the other side comes from .env.');
  process.exit(1);
}
if (!targetKeyPath && !sourceKeyPath && COMMIT) {
  console.error('Missing --target-key <testing key JSON> (or --source-key <production key JSON>).');
  process.exit(1);
}

/** The service account in .env, as a cert() argument. */
const envCredential = {
  projectId: process.env.FIREBASE_PROJECT_ID,
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
};

// With --source-key, production comes from the key file and .env is the target.
const sourceKey = sourceKeyPath ? JSON.parse(readFileSync(sourceKeyPath, 'utf8')) : undefined;
const SOURCE_PROJECT = sourceKey?.project_id ?? process.env.FIREBASE_PROJECT_ID;
const SOURCE_BUCKET = sourceKey
  ? (process.env.PROD_STORAGE_BUCKET ?? `${SOURCE_PROJECT}.firebasestorage.app`)
  : process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
// A dry run only reads production, so it can run before the testing key exists.
const targetKey = targetKeyPath ? JSON.parse(readFileSync(targetKeyPath, 'utf8')) : undefined;
const TARGET_PROJECT = sourceKey
  ? process.env.FIREBASE_PROJECT_ID
  : (targetKey?.project_id ?? 'smartan-rehabilitation-testing');
const TARGET_BUCKET = sourceKey
  ? process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
  : (process.env.TESTING_STORAGE_BUCKET ?? `${TARGET_PROJECT}.firebasestorage.app`);

if (!SOURCE_PROJECT || !TARGET_PROJECT || SOURCE_PROJECT === TARGET_PROJECT) {
  console.error(`Refusing to run: source=${SOURCE_PROJECT} target=${TARGET_PROJECT}.`);
  process.exit(1);
}

const source = initializeApp(
  { storageBucket: SOURCE_BUCKET, credential: cert(sourceKey ?? envCredential) },
  'source',
);
const targetCredential = targetKey ?? (sourceKey ? envCredential : undefined);
const target = targetCredential
  ? initializeApp({ storageBucket: TARGET_BUCKET, credential: cert(targetCredential) }, 'target')
  : undefined;

console.log(`${COMMIT ? 'COMMIT' : 'DRY RUN'}: ${SOURCE_PROJECT} -> ${TARGET_PROJECT}`);
console.log(`Storage: ${SOURCE_BUCKET} -> ${TARGET_BUCKET}\n`);

/* ---------------------------------------------------------------- Firestore */

const srcDb = getFirestore(source);
const dstDb = target ? getFirestore(target) : srcDb;

/** Re-home references onto the target db and rewrite bucket names in strings. */
function convert(value) {
  if (typeof value === 'string') return value.split(SOURCE_BUCKET).join(TARGET_BUCKET);
  if (value instanceof DocumentReference) return dstDb.doc(value.path);
  if (Array.isArray(value)) return value.map(convert);
  // Plain objects only - Timestamp, GeoPoint, Buffer etc. pass through as-is.
  if (value && typeof value === 'object' && value.constructor === Object) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, convert(v)]));
  }
  return value;
}

async function copyFirestore() {
  const writer = COMMIT ? dstDb.bulkWriter() : undefined;
  const counts = {};

  async function copyCollection(col) {
    // listDocuments also returns "missing" parents that only hold subcollections.
    for (const ref of await col.listDocuments()) {
      const snap = await ref.get();
      if (snap.exists) {
        counts[col.id] = (counts[col.id] ?? 0) + 1;
        if (COMMIT) writer.set(dstDb.doc(ref.path), convert(snap.data()));
      }
      for (const sub of await ref.listCollections()) await copyCollection(sub);
    }
  }

  for (const col of await srcDb.listCollections()) await copyCollection(col);
  await writer?.close();
  console.log('Firestore documents by collection:');
  for (const [name, n] of Object.entries(counts).sort()) console.log(`  ${name}: ${n}`);
}

/* --------------------------------------------------------------------- Auth */

function hashOptions() {
  const { PROD_HASH_KEY, PROD_HASH_SALT_SEPARATOR, PROD_HASH_ROUNDS, PROD_HASH_MEM_COST } = process.env;
  if (!PROD_HASH_KEY) return undefined;
  return {
    hash: {
      algorithm: 'SCRYPT',
      key: Buffer.from(PROD_HASH_KEY, 'base64'),
      saltSeparator: Buffer.from(PROD_HASH_SALT_SEPARATOR ?? '', 'base64'),
      rounds: Number(PROD_HASH_ROUNDS),
      memoryCost: Number(PROD_HASH_MEM_COST),
    },
  };
}

async function copyAuth() {
  const srcAuth = getAuth(source);
  const dstAuth = target && getAuth(target);
  const options = hashOptions();
  if (!options) console.warn('PROD_HASH_* not set: importing users WITHOUT passwords.');

  let total = 0;
  let failed = 0;
  let pageToken;
  do {
    const page = await srcAuth.listUsers(1000, pageToken);
    pageToken = page.pageToken;
    const records = page.users.map((u) => ({
      uid: u.uid,
      email: u.email,
      emailVerified: u.emailVerified,
      displayName: u.displayName,
      photoURL: u.photoURL,
      phoneNumber: u.phoneNumber,
      disabled: u.disabled,
      customClaims: u.customClaims,
      metadata: {
        creationTime: u.metadata.creationTime,
        lastSignInTime: u.metadata.lastSignInTime,
      },
      providerData: u.providerData
        .filter((p) => p.providerId !== 'password' && p.providerId !== 'phone')
        .map((p) => ({
          uid: p.uid,
          providerId: p.providerId,
          email: p.email,
          displayName: p.displayName,
          photoURL: p.photoURL,
        })),
      ...(options && u.passwordHash
        ? {
            passwordHash: Buffer.from(u.passwordHash, 'base64'),
            passwordSalt: Buffer.from(u.passwordSalt, 'base64'),
          }
        : {}),
    }));
    total += records.length;
    if (COMMIT && records.length) {
      const result = await dstAuth.importUsers(records, options);
      failed += result.failureCount;
      for (const e of result.errors) console.error(`  user ${records[e.index].uid}: ${e.error.message}`);
    }
  } while (pageToken);
  console.log(`Auth users: ${total}${COMMIT ? ` (failed: ${failed})` : ''}`);
}

/* ------------------------------------------------------------------ Storage */

async function copyStorage() {
  const srcBucket = getStorage(source).bucket();
  const dstBucket = target && getStorage(target).bucket();
  console.log('Storage: listing files in production...');
  const [files] = await srcBucket.getFiles();
  const totalBytes = files.reduce((sum, f) => sum + Number(f.metadata.size ?? 0), 0);
  const mb = (n) => (n / 1024 / 1024).toFixed(1);
  console.log(`Storage: ${files.length} files, ${mb(totalBytes)} MB to copy`);

  if (COMMIT) {
    // A few at a time: one-by-one is slow over many small clips, too many at once
    // floods the connection. Each line says the script is alive and how far it is.
    const CONCURRENCY = Number(process.env.STORAGE_CONCURRENCY ?? 6);
    let next = 0;
    let done = 0;
    let doneBytes = 0;
    let failed = 0;
    const started = Date.now();

    async function worker() {
      while (next < files.length) {
        const file = files[next++];
        const size = Number(file.metadata.size ?? 0);
        try {
          const [data] = await file.download();
          // Keeping firebaseStorageDownloadTokens keeps the token part of every
          // stored download URL valid in the testing bucket.
          await dstBucket.file(file.name).save(data, {
            resumable: false,
            metadata: {
              contentType: file.metadata.contentType,
              cacheControl: file.metadata.cacheControl,
              contentDisposition: file.metadata.contentDisposition,
              metadata: file.metadata.metadata,
            },
          });
          done += 1;
          doneBytes += size;
          const secs = Math.max(1, (Date.now() - started) / 1000);
          const left = doneBytes ? ((totalBytes - doneBytes) / (doneBytes / secs)) / 60 : 0;
          console.log(
            `  [${done + failed}/${files.length}] ${mb(doneBytes)}/${mb(totalBytes)} MB` +
              `  ~${left.toFixed(1)} min left  ${file.name}`
          );
        } catch (error) {
          failed += 1;
          console.error(`  [${done + failed}/${files.length}] FAILED ${file.name}: ${error.message}`);
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));
    console.log(`Storage objects copied: ${done} (failed: ${failed}, ${mb(doneBytes)} MB)`);
  } else {
    console.log(`Storage objects: ${files.length} (${mb(totalBytes)} MB)`);
  }
}

if (ONLY.has('firestore')) await copyFirestore();
if (ONLY.has('auth')) await copyAuth();
if (ONLY.has('storage')) await copyStorage();
if (!COMMIT) console.log('\nDry run only. Re-run with --commit to write to testing.');
