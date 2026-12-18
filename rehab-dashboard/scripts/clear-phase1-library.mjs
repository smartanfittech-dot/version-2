/**
 * Delete every exercise and protocol from the Reminder section's phase 1
 * collections.
 *
 *   node scripts/clear-phase1-library.mjs
 *
 * Deletes ALL documents in:
 *   /phase1_rehab_workouts      (exercise library)
 *   /phase1_program_templates   (protocols / templates)
 *
 * The live rehab_workouts / program_templates the rest of the app reads are
 * not touched.
 */

import { getFirestore } from 'firebase-admin/firestore';
import './lib/firebaseAdmin.mjs';

const WORKOUTS = 'phase1_rehab_workouts';
const TEMPLATES = 'phase1_program_templates';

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

const exercises = await deleteAll(WORKOUTS);
const templates = await deleteAll(TEMPLATES);

console.log(
  `\n  Deleted ${exercises} exercises from ${WORKOUTS}\n  Deleted ${templates} protocols from ${TEMPLATES}\n  (project ${process.env.FIREBASE_PROJECT_ID})\n`
);
