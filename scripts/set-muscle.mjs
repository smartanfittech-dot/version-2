/**
 * One-off: set the `muscle_position` field on specific /rehab_workouts
 * exercises, by id.
 *
 *   node scripts/set-muscle.mjs "Quadriceps" 1 2        # dry run
 *   node scripts/set-muscle.mjs "Quadriceps" 1 2 --commit
 */

import { getFirestore } from 'firebase-admin/firestore';
import './lib/firebaseAdmin.mjs';

const db = getFirestore();
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [muscle, ...ids] = args;
const commit = process.argv.includes('--commit');

if (!muscle || !ids.length) {
  console.error('Usage: node scripts/set-muscle.mjs <muscle> <exerciseId...> [--commit]');
  process.exit(1);
}

console.log(commit ? 'Mode: WRITE.' : 'Mode: dry run - nothing is written.');

let batch = db.batch();
let found = 0;
for (const id of ids) {
  const ref = db.collection('rehab_workouts').doc(id);
  const doc = await ref.get();
  if (!doc.exists) {
    console.log(`  SKIP ${id}: no such exercise`);
    continue;
  }
  found++;
  console.log(`  ${commit ? 'set' : 'would set'} ${id} (${doc.get('exercise_name') ?? ''}) muscle_position: "${doc.get('muscle_position') ?? ''}" -> "${muscle}"`);
  if (commit) batch.set(ref, { muscle_position: muscle }, { merge: true });
}

if (commit && found) await batch.commit();
console.log(commit ? `\nUpdated ${found} exercise(s).` : '\nDry run only. Re-run with --commit to write.');
