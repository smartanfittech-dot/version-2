/**
 * Check Physios Script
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

async function checkPhysios() {
  console.log('Checking physios collection...\n');

  const physiosSnapshot = await adminDb.collection('physios').get();
  console.log(`Total physios: ${physiosSnapshot.docs.length}\n`);

  physiosSnapshot.docs.forEach(doc => {
    const data = doc.data();
    console.log(`Physio ID: ${doc.id}`);
    console.log(`  Name: ${data.physio_name || 'No name'}`);
    console.log(`  Email: ${data.email || 'No email'}`);
    console.log('');
  });

  console.log('\n\nChecking users who are physios...');
  const usersSnapshot = await adminDb.collection('users').get();

  for (const userDoc of usersSnapshot.docs) {
    const userData = userDoc.data();

    // Check if this user has a corresponding physio document
    const physioDoc = await adminDb.collection('physios').doc(userDoc.id).get();

    if (physioDoc.exists) {
      console.log(`\nUser ${userDoc.id} (${userData.name}) IS a physio:`);
      console.log(`  Physio name: ${physioDoc.data()?.physio_name}`);

      // Check their patients
      const patientQuery1 = await adminDb.collection('users').where('physio_uid', '==', userDoc.id).get();
      const patientQuery2 = await adminDb.collection('users').where('physio_uids', 'array-contains', userDoc.id).get();

      const patientIds = new Set([
        ...patientQuery1.docs.map(d => d.id),
        ...patientQuery2.docs.map(d => d.id)
      ]);

      console.log(`  Number of patients: ${patientIds.size}`);

      if (patientIds.size > 0) {
        console.log('  Patients:');
        patientIds.forEach(id => {
          const patientDoc = usersSnapshot.docs.find(d => d.id === id);
          if (patientDoc) {
            console.log(`    - ${patientDoc.data().name} (${id})`);
          }
        });
      }
    }
  }
}

checkPhysios()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  });
