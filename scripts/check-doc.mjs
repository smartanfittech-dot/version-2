import { getFirestore } from 'firebase-admin/firestore';
import './lib/firebaseAdmin.mjs';

const db = getFirestore();
const id = process.argv[2];
const snap = await db.collection('rehab_workouts').doc(id).get();
console.log(snap.exists ? snap.data() : 'NOT FOUND');
