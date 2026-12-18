/**
 * One-off cleanup: remove the 33 exercises that were mistakenly added to
 * /phase1_rehab_workouts (the physio "Reminder" library) while targeting the
 * wrong collection - they belong only in /rehab_workouts (the admin "Rehab
 * Workouts" page), where they were re-added with numeric ids. Also removes
 * the matching Storage objects uploaded under phase1_rehab_workouts/.
 *
 * Only deletes docs whose id is in the known list below - never touches any
 * other exercise in that collection (list mode just reports what's there).
 *
 *   node scripts/cleanup-phase1-duplicates.mjs list      # show current docs
 *   node scripts/cleanup-phase1-duplicates.mjs delete    # delete the 33
 */

import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import './lib/firebaseAdmin.mjs';

const PREFIX = 'phase1_rehab_workouts';

const ADDED_IDS = [
  'ankle-pumps', 'bw-squats', 'childs-pose-with-foam-roller', 'glute-bridge', 'hamstring-curls',
  'heelslides', 'highsittingkneebent', 'isometric-concentration', 'lunges', 'mini-squats',
  'pronelegcurls', 'pronestraightlegraise', 'sidelyinglegraise', 'single-leg-balance', 'singlelegraise',
  'standing-hip-mobility-stretch', 'straightlegraise', 'thoracic-spine-foam-roller', 'vastersmedicallegraise', 'weight-shifts',
  'anatomy-avatar-cross-body-toe-touch-stretch', 'bb-back-squat', 'bb-single-leg-deadlift',
  'bw-lateral-lunge-exercise-guide', 'bodyweight-squat-exercise-guide', 'db-push-press-dip-to-press',
  'db-seated-arnold-press', 'kettlebell-good-morning-start-and-hinge', 'opposite-hand-standing-toe-touch',
  'russian-twist-with-ball-illustration', 'seated-arnold-press-guide', 'standing-arnold-press-mid-rotation',
  'standing-alternating-dumbbell-arnold-press',
];

const mode = process.argv[2];
const db = getFirestore();

if (mode === 'list') {
  const snap = await db.collection(PREFIX).get();
  console.log(`\n  ${PREFIX}: ${snap.size} doc(s) total\n`);
  for (const d of snap.docs) {
    const flag = ADDED_IDS.includes(d.id) ? '  [will delete]' : '';
    console.log(`  ${d.id}${flag}`);
  }
  process.exit(0);
}

if (mode !== 'delete') {
  console.error('Usage: node scripts/cleanup-phase1-duplicates.mjs list|delete');
  process.exit(1);
}

const bucket = getStorage().bucket(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);

let deleted = 0;
for (const id of ADDED_IDS) {
  const ref = db.collection(PREFIX).doc(id);
  const snap = await ref.get();
  if (!snap.exists) {
    console.log(`  ${id.padEnd(44)} -> no such doc, skipped`);
    continue;
  }
  await ref.delete();

  const objectName = `${PREFIX}/${id}.webp`;
  try {
    await bucket.file(objectName).delete();
  } catch (err) {
    if (err.code !== 404) throw err;
  }

  console.log(`  ${id.padEnd(44)} -> deleted (doc + storage object)`);
  deleted++;
}

console.log(`\n  Done. Deleted ${deleted} exercise(s) from /${PREFIX}.\n`);
