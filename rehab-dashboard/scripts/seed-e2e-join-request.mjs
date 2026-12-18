/**
 * Create (or remove) a dedicated test patient with a PENDING join request
 * against a physio, so the Playwright join-requests test
 * (e2e/reminder-join-requests.spec.ts) has something to accept.
 *
 * A join request is just an entry in the `physios[]` array on the patient's
 * own `users` document with status 2 (pending) - see
 * src/lib/patients/physioOnboarding.ts and MOBILE_CONTRACT.md. The decide
 * flow only looks at `physio_uid`, so the `join_code` here is cosmetic (shown
 * next to the request) rather than a real, currently-issued practice code.
 *
 *   node scripts/seed-e2e-join-request.mjs [physioEmail] --commit
 *   node scripts/seed-e2e-join-request.mjs --cleanup [physioEmail] --commit
 *
 * Dry run unless --commit is passed. Defaults to physio@smartan.com.
 */

import { adminAuth } from './lib/firebaseAdmin.mjs';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';

const db = getFirestore();

const TEST_PATIENT_EMAIL = 'e2e.joinrequest.patient@example.com';
const TEST_PATIENT_NAME = 'E2E Join Request Patient';
const JOIN_STATUS_PENDING = 2;

const argv = process.argv.slice(2);
const commit = argv.includes('--commit');
const args = argv.filter((a) => a !== '--commit' && a !== '--cleanup');
const cleanupMode = argv.includes('--cleanup');
const physioEmail = args[0] || 'physio@smartan.com';

async function cleanup() {
  const user = await adminAuth.getUserByEmail(TEST_PATIENT_EMAIL).catch(() => null);
  if (!user) return console.log(`No test patient (${TEST_PATIENT_EMAIL}) exists.`);

  if (!commit) {
    console.log(`Would delete the test patient ${TEST_PATIENT_EMAIL} (${user.uid}) and their users doc.`);
    return console.log('  --commit to apply.');
  }

  await db.collection('users').doc(user.uid).delete().catch(() => {});
  await adminAuth.deleteUser(user.uid);
  console.log(`Removed test patient ${TEST_PATIENT_EMAIL}.`);
}

async function seed() {
  const physio = await adminAuth.getUserByEmail(physioEmail);
  console.log(`Physio: ${physioEmail} (${physio.uid})`);
  console.log(`Patient: ${TEST_PATIENT_NAME} <${TEST_PATIENT_EMAIL}>`);

  if (!commit) return console.log('\nNothing written. --commit to apply.');

  let user = await adminAuth.getUserByEmail(TEST_PATIENT_EMAIL).catch(() => null);
  if (!user) {
    user = await adminAuth.createUser({
      email: TEST_PATIENT_EMAIL,
      password: 'e2e-test-patient-1234',
      displayName: TEST_PATIENT_NAME,
      emailVerified: true,
    });
    console.log(`  created auth user ${user.uid}`);
  } else {
    console.log(`  reusing auth user ${user.uid}`);
  }

  const docRef = db.collection('users').doc(user.uid);
  const existing = (await docRef.get()).get('physios');
  const links = Array.isArray(existing) ? existing : [];
  const without = links.filter((l) => l.physio_uid !== physio.uid);

  await docRef.set(
    {
      name: TEST_PATIENT_NAME,
      email: TEST_PATIENT_EMAIL,
      physios: [
        ...without,
        {
          physio_uid: physio.uid,
          join_code: 'E2E-TEST',
          status: JOIN_STATUS_PENDING,
          requested_at: Timestamp.now(),
        },
      ],
      // listPhysioJoinRequests / joinRequestCandidates find this patient by
      // `physio_uids array-contains`, not by scanning `physios[]`.
      physio_uids: FieldValue.arrayUnion(physio.uid),
      updated_at: Timestamp.now(),
    },
    { merge: true }
  );

  console.log(`  wrote users/${user.uid} with a pending request to ${physioEmail}`);
  console.log('\nOpen /dashboard/physio/join-requests as that physio - the test patient should be waiting.');
}

if (cleanupMode) {
  await cleanup();
} else {
  await seed();
}
