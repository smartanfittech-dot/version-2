/**
 * Move appointments from the top-level `appointments` collection to their
 * patients: users/{patientUid}/appointments/{appointmentId}.
 *
 * Each appointment keeps its id - assessment forms at
 * users/{patientUid}/intake_forms/{appointmentId} are linked by it - and gains
 * an `appointmentId` field, which the dashboard needs to find an appointment
 * by id across patients (see src/lib/appointments/paths.ts).
 *
 *   node scripts/migrate-appointments-to-users.mjs                # dry run
 *   node scripts/migrate-appointments-to-users.mjs --commit       # copy + verify
 *   node scripts/migrate-appointments-to-users.mjs --delete-old   # remove the old copies
 *
 * --commit only COPIES. The old collection stays as a backup, and the dashboard
 * ignores it (it reads only users/{uid}/appointments). Re-running is safe: an
 * appointment already copied is compared, not overwritten.
 *
 * --delete-old removes a top-level appointment only when its copy under the
 * patient exists and either matches field for field or was changed after the
 * move (a later updatedAt). Run it once the new code is live.
 */

import { readFileSync } from 'node:fs';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

function loadEnv() {
  const text = readFileSync(new URL('../.env', import.meta.url), 'utf8');
  for (const line of text.split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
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
  });
}

const db = getFirestore();
const commit = process.argv.includes('--commit');
const deleteOld = process.argv.includes('--delete-old');

/** Field-for-field equality, ignoring the added `appointmentId`. */
function same(a, b) {
  const strip = ({ appointmentId, ...rest }) => rest; // eslint-disable-line no-unused-vars
  const norm = (v) =>
    v && typeof v === 'object' && typeof v.toMillis === 'function'
      ? { __ts: v.toMillis() }
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x.localeCompare(y)).map(([k, x]) => [k, norm(x)]))
        : v;
  return JSON.stringify(norm(strip(a))) === JSON.stringify(norm(strip(b)));
}

const old = await db.collection('appointments').get();
console.log(`${old.size} appointment(s) in the top-level collection.`);
console.log(deleteOld ? 'Mode: DELETE old copies that are verified.' : commit ? 'Mode: COPY and verify.' : 'Mode: dry run - nothing is written.');

let copied = 0, alreadyThere = 0, verified = 0, deleted = 0, problems = 0;

for (const doc of old.docs) {
  const data = doc.data();
  const patientUid = data.patientUid;
  const label = `${doc.id} (${data.date} ${data.startTime}, ${data.type}, ${data.status})`;

  if (!patientUid || typeof patientUid !== 'string') {
    console.log(`  SKIP ${label}: no patientUid`);
    problems++;
    continue;
  }

  const target = db.collection('users').doc(patientUid).collection('appointments').doc(doc.id);
  const existing = await target.get();

  if (deleteOld) {
    // Deletable when the copy matches, or has been changed since the move
    // (a later updatedAt) - the dashboard writes only to the copy now, so a
    // newer copy is the truth and the old document is merely stale.
    const copy = existing.exists ? existing.data() : null;
    const newer = copy?.updatedAt?.toMillis && data.updatedAt?.toMillis && copy.updatedAt.toMillis() > data.updatedAt.toMillis();
    if (copy && (same(copy, data) || newer)) {
      await doc.ref.delete();
      console.log(`  deleted old ${label}${newer ? ' (its copy was changed after the move)' : ''}`);
      deleted++;
    } else {
      console.log(`  KEPT old ${label}: its copy under users/${patientUid} is missing or differs`);
      problems++;
    }
    continue;
  }

  if (existing.exists) {
    const copy = existing.data();
    const newer = copy.updatedAt?.toMillis && data.updatedAt?.toMillis && copy.updatedAt.toMillis() > data.updatedAt.toMillis();
    if (same(copy, data)) {
      console.log(`  already moved ${label}`);
      alreadyThere++;
    } else if (newer) {
      // Edited through the dashboard after the move; the copy is the truth.
      console.log(`  already moved ${label} - changed since the move, copy kept`);
      alreadyThere++;
    } else {
      console.log(`  DIFFERS ${label}: users/${patientUid}/appointments/${doc.id} exists with other data - left alone`);
      problems++;
    }
    continue;
  }

  console.log(`  ${commit ? 'copy' : 'would copy'} ${label} -> users/${patientUid}/appointments/${doc.id}`);
  if (!commit) continue;

  await target.set({ ...data, appointmentId: doc.id });
  const check = await target.get();
  if (check.exists && same(check.data(), data) && check.get('appointmentId') === doc.id) {
    copied++;
    verified++;
  } else {
    console.log(`  VERIFY FAILED for ${label}`);
    problems++;
  }
}

console.log(
  deleteOld
    ? `\nDeleted ${deleted}. Problems: ${problems}.`
    : `\nCopied ${copied} (verified ${verified}), already moved ${alreadyThere}. Problems: ${problems}.`
);
if (!commit && !deleteOld) console.log('Dry run only. Re-run with --commit to copy.');
process.exit(problems ? 1 : 0);
