/**
 * Create Physio User Documents
 *
 * Creates user documents for physios that exist in physios collection but not in users collection
 */

import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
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

async function createPhysioUsers() {
  console.log('[CreatePhysioUsers] Creating missing physio user documents...\n');

  // Get all physios
  const physiosSnapshot = await adminDb.collection('physios').get();

  for (const physioDoc of physiosSnapshot.docs) {
    const physioId = physioDoc.id;
    const physioData = physioDoc.data();

    console.log(`Checking physio: ${physioData.physio_name} (${physioId})`);

    // Check if user document exists
    const userDoc = await adminDb.collection('users').doc(physioId).get();

    if (!userDoc.exists) {
      console.log(`  Creating user document...`);

      // Create user document
      await adminDb.collection('users').doc(physioId).set({
        name: physioData.physio_name,
        email: physioData.email || '',
        role: 'physio',
        created_at: Timestamp.now(),
        updated_at: Timestamp.now(),
      });

      console.log(`  ✓ Created user document for ${physioData.physio_name}`);
    } else {
      console.log(`  User document already exists`);
    }
  }

  console.log('\n[CreatePhysioUsers] Done!');
}

createPhysioUsers()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  });
