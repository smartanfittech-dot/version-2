/**
 * Create the shared development sign-ins.
 *
 *   npm run seed:users
 *
 * These replace the credentials that used to be hardcoded in the sign-in page.
 * They are weak and shared on purpose - convenient for local work, and they
 * must never exist in a production project.
 */

import { provisionUser } from './lib/firebaseAdmin.mjs';

const TEST_USERS = [
  { email: 'doctor@smartan.com', password: 'doctor123', role: 'doctor' },
  { email: 'physio@smartan.com', password: 'physio123', role: 'physio' },
];

let failed = false;

for (const { email, password, role } of TEST_USERS) {
  try {
    const user = await provisionUser(email, role, password);
    console.log(`  ok    ${user.email.padEnd(24)} ${user.role.padEnd(8)} uid ${user.uid}`);
  } catch (error) {
    failed = true;
    console.error(`  FAIL  ${email.padEnd(24)} ${error.message}`);
  }
}

console.log(failed ? '\nSome users could not be seeded.' : '\nTest users ready.');
process.exit(failed ? 1 : 0);
