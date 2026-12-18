/**
 * List All Channels Script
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

async function listAllChannels() {
  console.log('Listing all channels in the database...\n');

  // Get all users
  const usersSnapshot = await adminDb.collection('users').get();

  for (const userDoc of usersSnapshot.docs) {
    const userData = userDoc.data();
    const channelsSnapshot = await adminDb
      .collection('users')
      .doc(userDoc.id)
      .collection('channels')
      .get();

    if (!channelsSnapshot.empty) {
      console.log(`\n${userData.name || userDoc.id} (${userDoc.id}):`);
      console.log(`  Total channels: ${channelsSnapshot.docs.length}`);

      channelsSnapshot.docs.forEach(channelDoc => {
        const channelData = channelDoc.data();
        console.log(`  - Channel ID: ${channelDoc.id}`);
        console.log(`    Other participant: ${channelData.other_participant_name} (${channelData.other_participant_uid})`);
        console.log(`    Last message: ${channelData.last_message || '(none)'}`);
      });
    }
  }

  console.log('\n\nDone!');
}

listAllChannels()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  });
