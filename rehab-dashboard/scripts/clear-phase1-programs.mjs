/**
 * Delete every assigned program from the Reminder app's phase 1 collection.
 *
 *   node scripts/clear-phase1-programs.mjs
 *
 * Deletes ALL documents in:
 *   /phase1_rehab_programs   (per-patient assigned exercise days)
 *
 * The exercise library (phase1_rehab_workouts) and protocols
 * (phase1_program_templates) are not touched.
 */

import { getFirestore } from 'firebase-admin/firestore';
import './lib/firebaseAdmin.mjs';

const PROGRAMS = 'phase1_rehab_programs';

const db = getFirestore();

async function deleteAll(collection) {
  const snap = await db.collection(collection).get();
  let batch = db.batch();
  let pending = 0;
  for (const doc of snap.docs) {
    batch.delete(doc.ref);
    if (++pending >= 400) {
      await batch.commit();
      batch = db.batch();
      pending = 0;
    }
  }
  if (pending) await batch.commit();
  return snap.size;
}

const programs = await deleteAll(PROGRAMS);

console.log(`\n  Deleted ${programs} programs from ${PROGRAMS}\n  (project ${process.env.FIREBASE_PROJECT_ID})\n`);
