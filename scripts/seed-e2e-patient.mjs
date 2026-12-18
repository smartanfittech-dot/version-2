/**
 * Create (or remove) a dedicated test patient already approved into a
 * physio's Reminder roster, so the Playwright reminder-flow test
 * (e2e/reminder.spec.ts) has someone to open and assign exercises to.
 *
 * Writes only `users/{uid}` with a `physios[]` entry shaped exactly like an
 * approved Reminder join (see src/shared/physioMembership.ts) - the same
 * thing `linkReminderJoin` would write for a real join-code approval.
 *
 *   node scripts/seed-e2e-patient.mjs [physioEmail] --commit
 *   node scripts/seed-e2e-patient.mjs --cleanup [physioEmail] --commit
 *
 * Dry run unless --commit is passed. Defaults to physio@smartan.com.
 */

import { adminAuth } from './lib/firebaseAdmin.mjs';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';

const db = getFirestore();

const TEST_PATIENT_EMAIL = 'e2e.reminder.patient@example.com';
const TEST_PATIENT_NAME = 'E2E Test Patient';
const JOIN_STATUS_APPROVED = 0;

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

  const physioRef = db.collection('physios').doc(physio.uid);
  const physioDoc = await physioRef.get();
  const currentAccess = physioDoc.get('app_access') ?? 'full';
  const needsReminderAccess = currentAccess === 'full';
  if (needsReminderAccess) {
    console.log(`  app_access is "${currentAccess}" — this physio cannot open /reminder yet.`);
    console.log(`  Will upgrade physios/${physio.uid}.app_access to "both" (keeps full access, adds Reminder).`);
  }

  if (!commit) return console.log('\nNothing written. --commit to apply.');

  if (needsReminderAccess) {
    await physioRef.set({ app_access: 'both' }, { merge: true });
    console.log(`  set physios/${physio.uid}.app_access = "both"`);
  }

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
          status: JOIN_STATUS_APPROVED,
          access: 'reminder',
          source: 'phone',
          requested_at: Timestamp.now(),
        },
      ],
      // linkedPhysioDocs (src/lib/patients/registry.ts) finds a patient by
      // `physio_uids array-contains`, not by scanning `physios[]`.
      physio_uids: FieldValue.arrayUnion(physio.uid),
      updated_at: Timestamp.now(),
    },
    { merge: true }
  );

  console.log(`  wrote users/${user.uid} with an approved 'reminder' link to ${physioEmail}`);
  console.log('\nOpen /dashboard/physio/reminder as that physio - the test patient should now be listed.');
}

if (cleanupMode) {
  await cleanup();
} else {
  await seed();
}
