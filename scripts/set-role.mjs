/**
 * Onboard a doctor or physiotherapist.
 *
 *   npm run set-role -- someone@clinic.com doctor "Dr Someone" [password]
 *   npm run set-role -- newphysio@clinic.com physio "Ganesh" SomePassword123
 *
 * Creates the Firebase account if it does not exist, then writes the record
 * that grants the role: /doctors/{uid} or /physios/{uid}.
 *
 * There are no custom claims any more. The collections are the single source
 * of truth - which is why creating the account and its record by hand in the
 * console works exactly as well as this script does.
 */

import { adminAuth } from './lib/firebaseAdmin.mjs';
import { getFirestore } from 'firebase-admin/firestore';

const db = getFirestore();
const [email, role, displayName, password] = process.argv.slice(2);

if (!email || !role || !['doctor', 'physio'].includes(role)) {
  console.error('Usage: npm run set-role -- <email> <doctor|physio> [name] [password]');
  console.error('The password is only needed when creating a new account.');
  process.exit(1);
}

let user = await adminAuth.getUserByEmail(email).catch(() => null);

if (!user) {
  if (!password) {
    console.error(`${email} does not exist. Pass a password to create the account.`);
    process.exit(1);
  }
  user = await adminAuth.createUser({ email, password, emailVerified: true });
  console.log(`\n  created account ${email}`);
} else if (password) {
  await adminAuth.updateUser(user.uid, { password });
  console.log(`\n  updated the password for ${email}`);
}

const name = displayName || email.split('@')[0];

if (role === 'doctor') {
  // Field names follow the registry's own convention for each collection.
  await db
    .collection('doctors')
    .doc(user.uid)
    .set({ doctor_name: name, email, docID: '', hospitalID: '' }, { merge: true });
  console.log(`  /doctors/${user.uid} -> ${name}`);
  console.log('  Set docID and hospitalID on that record; they are left blank rather than invented.');
} else {
  await db
    .collection('physios')
    .doc(user.uid)
    .set({ physioID: user.uid, physio_name: name, physio_email: email }, { merge: true });
  console.log(`  /physios/${user.uid} -> ${name}`);
  console.log('  Assign patients to this id, or their caseload stays empty.');
}

console.log('\n  They can sign in immediately - the role comes from the record, not a token.\n');
