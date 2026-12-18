/**
 * Patch a few fields on an existing /rehab_workouts exercise, without
 * touching the image or any field not passed. Values must already be the
 * stored slug (e.g. "quadriceps", "acl"), not the display label.
 *
 *   node scripts/update-exercise-fields.mjs <id> muscle=quadriceps position=standing condition=acl
 */

import { getFirestore } from 'firebase-admin/firestore';
import './lib/firebaseAdmin.mjs';

const [, , id, ...pairs] = process.argv;
if (!id || !pairs.length) {
  console.error('Usage: node scripts/update-exercise-fields.mjs <id> key=value [key=value ...]');
  process.exit(1);
}

const FIELD = { muscle: 'muscle_position', secondaryMuscle: 'secondary_muscle', position: 'position', condition: 'condition', name: 'exercise_name' };

const updates = {};
for (const pair of pairs) {
  const [key, ...rest] = pair.split('=');
  const value = rest.join('=');
  const field = FIELD[key];
  if (!field) {
    console.error(`Unknown field "${key}". Use one of: ${Object.keys(FIELD).join(', ')}`);
    process.exit(1);
  }
  updates[field] = value;
}

const db = getFirestore();
const ref = db.collection('rehab_workouts').doc(id);
const snap = await ref.get();
if (!snap.exists) {
  console.error(`No exercise with id "${id}".`);
  process.exit(1);
}

await ref.set(updates, { merge: true });
console.log(`\n  ${id} updated:`, updates, '\n');
console.log(await (await ref.get()).data());
