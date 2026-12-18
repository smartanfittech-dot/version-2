/**
 * Set every exercise in the full-access catalogue (/rehab_workouts) to one
 * injury/condition - a one-off bulk edit for when the whole library is for a
 * single condition, rather than clicking Edit on each exercise by hand.
 *
 *   node scripts/set-workouts-condition.mjs acl                # dry run
 *   node scripts/set-workouts-condition.mjs acl --commit        # write
 *
 * The condition must be one of src/lib/rehab/conditions.ts's CONDITIONS.
 * Only exercises whose `condition` is not already this value are touched.
 */

import { getFirestore } from 'firebase-admin/firestore';
import './lib/firebaseAdmin.mjs';

// Mirrors src/lib/rehab/conditions.ts - kept in sync by hand, since that
// module is TypeScript and this script runs in plain Node.
const CONDITIONS = [
  'acl',
  'meniscus_tear',
  'knee_osteoarthritis',
  'post_op_knee',
  'ankle_sprain',
  'rotator_cuff',
  'frozen_shoulder',
  'tennis_elbow',
  'hamstring_strain',
  'low_back_pain',
  'cervical_spondylosis',
  'plantar_heel_pain',
];

const db = getFirestore();
const [condition] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const commit = process.argv.includes('--commit');

if (!condition || !CONDITIONS.includes(condition)) {
  console.error(`Usage: node scripts/set-workouts-condition.mjs <condition> [--commit]\nCondition must be one of: ${CONDITIONS.join(', ')}`);
  process.exit(1);
}

const snap = await db.collection('rehab_workouts').get();
const toUpdate = snap.docs.filter((d) => d.get('condition') !== condition);

console.log(`${snap.size} exercise(s) in rehab_workouts. ${toUpdate.length} need condition "${condition}".`);
console.log(commit ? 'Mode: WRITE.' : 'Mode: dry run - nothing is written.');

if (commit) {
  let batch = db.batch();
  let pending = 0;
  for (const doc of toUpdate) {
    batch.set(doc.ref, { condition }, { merge: true });
    if (++pending >= 400) {
      await batch.commit();
      batch = db.batch();
      pending = 0;
    }
  }
  if (pending) await batch.commit();
  console.log(`\nUpdated ${toUpdate.length} exercise(s).`);
} else {
  for (const doc of toUpdate) {
    console.log(`  would set ${doc.id} (${doc.get('exercise_name') ?? ''}) -> condition: ${condition}`);
  }
  console.log('\nDry run only. Re-run with --commit to write.');
}
