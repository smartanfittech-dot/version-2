/**
 * Load the rehab phase 1 exercise library into its SEPARATE collections, for
 * the Reminder section of the physio dashboard.
 *
 *   npm run seed:phase1
 *
 * Source: scripts/data/phase1-exercise-library.json - copied from the phase 1
 * project, parsed from "Rehab_Exercise_Library_by_Injury.pdf"
 * (12 conditions x 10 exercises).
 *
 * Writes ONLY:
 *   /phase1_rehab_workouts/{LBP-01 ...}   one exercise per condition entry
 *   /phase1_program_templates/TPL-{LBP}   one template per pain condition
 *
 * The live rehab_workouts / program_templates the app reads are not touched.
 * Safe to re-run: same ids are overwritten, and an image already uploaded to
 * an exercise is kept.
 */

import { readFileSync } from 'node:fs';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import './lib/firebaseAdmin.mjs';

const WORKOUTS = 'phase1_rehab_workouts';
const TEMPLATES = 'phase1_program_templates';

const db = getFirestore();
const { conditions } = JSON.parse(
  readFileSync(new URL('./data/phase1-exercise-library.json', import.meta.url), 'utf8')
);

const existing = new Map((await db.collection(WORKOUTS).get()).docs.map((d) => [d.id, d.data()]));

let batch = db.batch();
let pending = 0;
const flush = async () => {
  if (pending) await batch.commit();
  batch = db.batch();
  pending = 0;
};

let exercises = 0;
for (const c of conditions) {
  for (const e of c.exercises) {
    batch.set(db.collection(WORKOUTS).doc(e.id), {
      exercise_id: e.id,
      exercise_name: e.name,
      muscle_position: c.region,
      position: e.position,
      position_detail: e.positionDetail,
      condition: c.condition,
      category: e.category,
      cue: e.cue,
      dose: e.dose,
      camera_rating: e.camera,
      evidence: e.evidence,
      exercise_img: existing.get(e.id)?.exercise_img ?? '',
    });
    exercises++;
    if (++pending >= 400) await flush();
  }

  batch.set(db.collection(TEMPLATES).doc(`TPL-${c.prefix}`), {
    template_name: c.condition,
    description: c.title,
    category: 'beginner',
    exercise_ids: c.exercises.map((e) => e.id),
    created_by: 'seed',
    created_at: Timestamp.now(),
  });
  pending++;
}
await flush();

console.log(
  `\n  ${exercises} exercises -> ${WORKOUTS}\n  ${conditions.length} templates -> ${TEMPLATES}\n  (project ${process.env.FIREBASE_PROJECT_ID})\n`
);
