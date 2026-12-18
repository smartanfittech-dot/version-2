/**
 * One-off: create the "Sportsmed" physio account (sportsmed@smartan.ai),
 * in the same shape invitations.ts writes for an accepted invite (see
 * src/lib/physios/invitations.ts and src/lib/patients/physioCodes.ts).
 *
 * Looked up by email and lets Firebase assign the uid, so this can never
 * collide with an existing physio's account the way a hand-picked uid could.
 *
 * Safe to re-run: converges on the same state rather than creating duplicates.
 */

import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { adminAuth } from './lib/firebaseAdmin.mjs';

const db = getFirestore();

const EMAIL = 'sportsmed@smartan.ai';
const PASSWORD = '123456';
const NAME = 'Sportsmed';
const CLINIC = 'Smartan';
const SPECIALIZATION = '';
const JOIN_CODE = 'SMA-REHAB-011';

async function main() {
  let user;
  try {
    user = await adminAuth.getUserByEmail(EMAIL);
    await adminAuth.updateUser(user.uid, { password: PASSWORD, displayName: NAME, emailVerified: true });
    console.log(`Existing auth user updated: ${user.uid}`);
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
    user = await adminAuth.createUser({ email: EMAIL, password: PASSWORD, displayName: NAME, emailVerified: true });
    console.log(`Created auth user: ${user.uid}`);
  }
  const uid = user.uid;

  // Refuse to hand out a code already pointing at someone else.
  const codeRef = db.collection('join_codes').doc(JOIN_CODE);
  const codeSnap = await codeRef.get();
  if (codeSnap.exists && codeSnap.get('physio_uid') && codeSnap.get('physio_uid') !== uid) {
    throw new Error(`${JOIN_CODE} is already assigned to physio ${codeSnap.get('physio_uid')}; refusing to overwrite.`);
  }

  // Refuse to move this physio off a code they already hold.
  const physioRef = db.collection('physios').doc(uid);
  const physioSnap = await physioRef.get();
  const existingCode = physioSnap.exists ? physioSnap.get('join_code') : null;
  if (existingCode && existingCode !== JOIN_CODE) {
    throw new Error(`Physio ${uid} already holds join_code ${existingCode}; refusing to overwrite with ${JOIN_CODE}.`);
  }

  // Field names match invitations.ts / invite.ts, so this physio is
  // indistinguishable from one created through the normal invite flow.
  await physioRef.set(
    {
      physioID: uid,
      physio_name: NAME,
      physio_email: EMAIL,
      physio_clinic: CLINIC,
      physio_specialization: SPECIALIZATION,
      physio_caseload: null,
      app_access: 'full',
      join_code: JOIN_CODE,
      created_at: Timestamp.now(),
    },
    { merge: true }
  );
  console.log(`physios/${uid} written.`);

  await codeRef.set(
    {
      physio_uid: uid,
      workspace_id: '',
      physio_name: NAME,
      practice_name: CLINIC,
      active: true,
      created_at: Timestamp.now(),
    },
    { merge: true }
  );
  console.log(`join_codes/${JOIN_CODE} written.`);

  // Keep the shared counter ahead of this hand-assigned number, so the next
  // physio invited through the normal flow cannot be issued SMA-REHAB-011 too.
  const counterRef = db.collection('counters').doc('physio_join_code');
  await db.runTransaction(async (tx) => {
    const counter = await tx.get(counterRef);
    const next = typeof counter.get('next') === 'number' ? counter.get('next') : 1;
    if (next <= 11) tx.set(counterRef, { next: 12 }, { merge: true });
  });

  console.log('\nDone.');
  console.log(`  uid:       ${uid}`);
  console.log(`  email:     ${EMAIL}`);
  console.log(`  join_code: ${JOIN_CODE}`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  });
