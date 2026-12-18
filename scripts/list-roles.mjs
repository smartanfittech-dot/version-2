/**
 * Show every account and the role it resolves to.
 *
 *   npm run roles
 *
 * A role is membership in a collection, not a token claim: a document at
 * /doctors/{uid} makes you a doctor, /physios/{uid} a physiotherapist. An
 * account in neither cannot sign in - `createSession` refuses it.
 */

import { adminAuth } from './lib/firebaseAdmin.mjs';
import { getFirestore } from 'firebase-admin/firestore';

const db = getFirestore();

const { users } = await adminAuth.listUsers(1000);

// Both collections are keyed by uid, so membership is a direct lookup.
const doctors = new Map((await db.collection('doctors').get()).docs.map((d) => [d.id, d.data()]));
const physios = new Map((await db.collection('physios').get()).docs.map((d) => [d.id, d.data()]));

const name = (r) =>
  r ? r.doctor_name ?? r.physio_name ?? '' : '';

const rows = users.map((u) => {
  const doctor = doctors.get(u.uid);
  const physio = physios.get(u.uid);
  return {
    email: u.email ?? u.phoneNumber ?? '(no email)',
    role: doctor ? 'doctor' : physio ? 'physio' : null,
    record: name(doctor ?? physio),
  };
});

rows.sort((a, b) => (a.role ?? 'zz').localeCompare(b.role ?? 'zz') || a.email.localeCompare(b.email));

console.log();
console.log(`  ${'ACCOUNT'.padEnd(28)} ${'ROLE'.padEnd(10)} RECORD`);
console.log(`  ${'-'.repeat(28)} ${'-'.repeat(10)} ${'-'.repeat(26)}`);
for (const r of rows) {
  console.log(`  ${r.email.padEnd(28)} ${(r.role ?? 'none').padEnd(10)} ${r.record}`);
}

// Records whose document id is not an Auth account are unreachable.
for (const [label, map] of [['doctors', doctors], ['physios', physios]]) {
  for (const id of map.keys()) {
    if (!users.some((u) => u.uid === id)) {
      console.log(`\n  ORPHAN: /${label}/${id} has no Auth account.`);
    }
  }
}

const missing = rows.filter((r) => !r.role).length;
console.log(`\n  ${rows.length} account(s); ${missing} cannot sign in (no doctor or physio record).\n`);
