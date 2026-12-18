/**
 * Check Users Script
 */

import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '..', '.env.local') });
if (!process.env.FIREBASE_PROJECT_ID) {
  dotenv.config({ path: path.join(__dirname, '..', '.env') });
}

function initAdminApp() {
  if (getApps().length) return getApp();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  return initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID!,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
      privateKey: privateKey!,
    }),
  });
}

const adminDb = getFirestore(initAdminApp());

async function checkUsers() {
  console.log('Checking user uSh2RbDYRpRTIlCZwoOO5Y4YKIL2...\n');

  const userDoc = await adminDb.collection('users').doc('uSh2RbDYRpRTIlCZwoOO5Y4YKIL2').get();

  if (userDoc.exists) {
    console.log('User EXISTS in users collection:');
    console.log(JSON.stringify(userDoc.data(), null, 2));
  } else {
    console.log('User DOES NOT EXIST in users collection');
  }

  console.log('\n\nChecking all users in collection:');
  const usersSnapshot = await adminDb.collection('users').get();
  console.log(`Total users: ${usersSnapshot.docs.length}\n`);

  usersSnapshot.docs.forEach(doc => {
    const data = doc.data();
    console.log(`- ${doc.id}: ${data.name || data.email || 'No name'}`);
  });

  console.log('\n\nChecking patient_links:');
  const patientLinks = await adminDb.collection('patient_links').get();
  console.log(`Total patient_links: ${patientLinks.docs.length}\n`);

  patientLinks.docs.forEach(doc => {
    const data = doc.data();
    console.log(`- ${doc.id}: Patient ${data.patient_uid} (${data.patient_name}) -> Physio ${data.physio_uid}`);
  });
}

checkUsers()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  });
