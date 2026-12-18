/**
 * Set the password of an existing account, and nothing else.
 *
 *   npm run set-password -- someone@clinic.com
 *
 * The new password is asked for at the prompt, so it stays out of shell
 * history. Runs against whichever project .env points at, and prints it first.
 *
 * Why this exists: scripts/migrate-to-testing.mjs copies users into the
 * testing project WITHOUT passwords unless production's hash parameters are
 * supplied, so a copied account cannot sign in there with its production
 * password. `set-role` can also set a password, but it rewrites the role
 * record too - this touches only the password.
 */

import { createInterface } from 'node:readline/promises';
import { adminAuth } from './lib/firebaseAdmin.mjs';

const [email] = process.argv.slice(2);
if (!email) {
  console.error('Usage: npm run set-password -- <email>');
  process.exit(1);
}

const user = await adminAuth.getUserByEmail(email).catch(() => null);
if (!user) {
  console.error(`${email} has no account in project ${process.env.FIREBASE_PROJECT_ID}.`);
  process.exit(1);
}

console.log(`\n  Project: ${process.env.FIREBASE_PROJECT_ID}`);
console.log(`  Account: ${email} (${user.uid})\n`);

const rl = createInterface({ input: process.stdin, output: process.stdout });
const password = await rl.question('  New password (min 6 characters): ');
rl.close();

if (password.length < 6) {
  console.error('  Firebase requires at least 6 characters. Nothing was changed.');
  process.exit(1);
}

await adminAuth.updateUser(user.uid, { password });
console.log(`\n  Password updated. ${email} can sign in with it now.\n`);
