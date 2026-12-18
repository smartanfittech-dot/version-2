/**
 * Simulate a patient joining, without the mobile app.
 *
 * The app does three things the dashboard cannot do for itself: it creates a
 * patient's Auth account, writes their `users` profile, and creates a join
 * request against a practice's code. Until the app is wired up, this stands in
 * for all three so the approval flow can actually be exercised.
 *
 * Writes only to the collections the app owns - it is a test double for the
 * app, not a back door into the dashboard. A join request is an entry in the
 * `physios` array on the patient's own `users` document; see
 * MOBILE_CONTRACT.md.
 *
 *   node scripts/simulate-join.mjs <JOINCODE> "<Patient Name>" [email]
 *   node scripts/simulate-join.mjs --cleanup <email>
 *
 * Dry run unless --commit is passed.
 */

import { readFileSync } from 'node:fs';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

function loadEnv() {
  const text = readFileSync(new URL('../.env', import.meta.url), 'utf8');
  for (const line of text.split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (m) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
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
const auth = getAuth();

const argv = process.argv.slice(2);
const commit = argv.includes('--commit');
const args = argv.filter((a) => a !== '--commit');

async function cleanup(email) {
  const user = await auth.getUserByEmail(email).catch(() => null);
  if (!user) return console.log(`No account for ${email}.`);

  if (!commit) {
    console.log(`Would delete the test patient ${email} (${user.uid}),`);
    console.log('  their users document and patient link.');
    return console.log('  --commit to apply.');
  }

  await db.collection('patient_links').doc(user.uid).delete().catch(() => {});
  await db.collection('users').doc(user.uid).delete().catch(() => {});
  await auth.deleteUser(user.uid);

  console.log(`Removed test patient ${email}.`);
}

async function join(code, name, email) {
  const joinCode = code.trim().toUpperCase();

  const codeDoc = await db.collection('join_codes').doc(joinCode).get();
  if (!codeDoc.exists) throw new Error(`No such join code: ${joinCode}`);
  if (codeDoc.get('active') !== true) throw new Error(`Join code ${joinCode} is no longer active.`);

  const physioUid = codeDoc.get('physio_uid');
  const workspaceId = codeDoc.get('workspace_id');

  console.log(`Code ${joinCode}`);
  console.log(`  practice : ${codeDoc.get('practice_name')}`);
  console.log(`  physio   : ${codeDoc.get('physio_name')} (${physioUid})`);
  console.log(`  workspace: ${workspaceId}`);
  console.log(`  patient  : ${name} <${email}>`);

  if (!commit) return console.log('\nNothing written. --commit to apply.');

  // 1. The patient's Auth account, as the app would create it.
  let user = await auth.getUserByEmail(email).catch(() => null);
  if (!user) {
    user = await auth.createUser({ email, password: 'test-patient-1234', displayName: name });
    console.log(`\n  created auth user ${user.uid}`);
  } else {
    console.log(`\n  reusing auth user ${user.uid}`);
  }

  // 2. Their profile, in the app-owned collection.
  await db.collection('users').doc(user.uid).set({ name, email }, { merge: true });
  console.log('  wrote users/' + user.uid);

  // 3. The join request, appended to the patient's own document. Same shape
  //    the app writes - see MOBILE_CONTRACT.md.
  const existing = (await db.collection('users').doc(user.uid).get()).get('physios');
  const links = Array.isArray(existing) ? existing : [];
  const without = links.filter((l) => l.physio_uid !== physioUid);

  await db.collection('users').doc(user.uid).set(
    {
      physios: [
        ...without,
        {
          physio_uid: physioUid,
          join_code: joinCode,
          status: 2, // pending
          requested_at: Timestamp.now(),
        },
      ],
      physio_uids: FieldValue.arrayUnion(physioUid),
      updated_at: Timestamp.now(),
    },
    { merge: true }
  );

  console.log(`  wrote users/${user.uid} physios[] entry for ${physioUid} (status 2, pending)`);
  console.log('\nOpen /dashboard/physio. It should be under "Waiting to join".');
}

if (args[0] === '--cleanup') {
  await cleanup(args[1]);
} else if (args.length >= 2) {
  await join(args[0], args[1], args[2] || `test.${Date.now()}@example.com`);
} else {
  console.log('Usage:');
  console.log('  node scripts/simulate-join.mjs <JOINCODE> "<Patient Name>" [email] [--commit]');
  console.log('  node scripts/simulate-join.mjs --cleanup <email> [--commit]');
  process.exit(1);
}
