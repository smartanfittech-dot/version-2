/**
 * Key a doctor record by their Firebase Auth uid.
 *
 *   npm run link-doctor -- doctor@smartan.ai                 # adopt the only unlinked record
 *   npm run link-doctor -- doctor@smartan.ai XvwObmZNTW78Lzi # adopt a specific record
 *   npm run link-doctor -- newdoc@clinic.com --new           # create a fresh record
 *
 * Follows the convention already used by /users and /gym_sessions in this
 * project: the document id is the Auth uid, so no join field is needed.
 *
 * This does NOT authenticate anyone. Firebase Auth verifies the password; this
 * only says which domain record belongs to an already-verified account. The
 * existing fields (doc_id, hospital_id) are carried across untouched, because
 * they come from the system that writes this collection - not from here.
 */

import { adminAuth } from './lib/firebaseAdmin.mjs';
import { getFirestore } from 'firebase-admin/firestore';

const db = getFirestore();
const [email, target] = process.argv.slice(2);

if (!email) {
  console.error('Usage: npm run link-doctor -- <email> [documentId | --new]');
  process.exit(1);
}

const user = await adminAuth.getUserByEmail(email).catch(() => null);
if (!user) {
  console.error(`No Firebase account for ${email}. Create it first:`);
  console.error(`  npm run set-role -- ${email} doctor <password>`);
  process.exit(1);
}

if (user.customClaims?.role !== 'doctor') {
  console.error(`${email} has role "${user.customClaims?.role ?? 'none'}", not doctor.`);
  console.error(`  npm run set-role -- ${email} doctor`);
  process.exit(1);
}

const target_ref = db.collection('doctors').doc(user.uid);

if ((await target_ref.get()).exists) {
  console.log(`\n  /doctors/${user.uid} already exists for ${email}.\n`);
  process.exit(0);
}

if (target === '--new') {
  // doc_id and hospital_id belong to the upstream system; leaving them null is
  // honest, and better than inventing numbers that collide with real ones.
  await target_ref.set({ doc_name: email.split('@')[0], doc_id: null, hospital_id: null });
  console.log(`\n  created /doctors/${user.uid}  (doc_id and hospital_id left blank)\n`);
  process.exit(0);
}

// Adopt an existing record: everything not already keyed by an Auth uid.
const all = await db.collection('doctors').get();

// A record is "unlinked" when its id is not an Auth uid - i.e. it still has
// the auto-generated id the upstream system gave it.
const candidates = [];
for (const doc of all.docs) {
  if (doc.id === user.uid) continue;
  const isUid = await adminAuth.getUser(doc.id).then(() => true).catch(() => false);
  if (!isUid) candidates.push(doc);
}

const chosen = target ? candidates.find((d) => d.id === target) : candidates[0];

if (!chosen) {
  console.error('\n  No unlinked /doctors record to adopt.');
  if (candidates.length) console.error('  Available:', candidates.map((d) => d.id).join(', '));
  console.error('  Use --new to create one instead.\n');
  process.exit(1);
}

if (!target && candidates.length > 1) {
  console.error('\n  Several unlinked records; name the one you want:');
  candidates.forEach((d) => console.error(`    ${d.id}  ${d.data().doc_name}`));
  console.error();
  process.exit(1);
}

const data = chosen.data();
await target_ref.set(data);
await chosen.ref.delete();

console.log(`\n  /doctors/${chosen.id}  ->  /doctors/${user.uid}`);
console.log(`  ${data.doc_name} is now ${email}`);
console.log(`  carried over: doc_id=${data.doc_id}, hospital_id=${data.hospital_id}\n`);
