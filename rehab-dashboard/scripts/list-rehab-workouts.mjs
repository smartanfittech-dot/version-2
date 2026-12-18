import { getFirestore } from 'firebase-admin/firestore';
import './lib/firebaseAdmin.mjs';

const db = getFirestore();
const snap = await db.collection('rehab_workouts').get();
const rows = snap.docs
  .map((d) => ({ id: d.id, name: d.data().exercise_name, img: !!d.data().exercise_img }))
  .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
for (const r of rows) console.log(`${String(r.id).padEnd(5)} ${r.img ? 'img' : 'NO-IMG'}  ${r.name}`);
console.log('TOTAL', rows.length);
