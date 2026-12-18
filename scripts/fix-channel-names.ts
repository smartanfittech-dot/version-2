/**
 * Fix Channel Names Script
 *
 * Updates channel participant names to show correct names instead of "Physiotherapist"
 */

import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { fileURLToPath } from 'url';

// Get __dirname equivalent in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables (try .env.local first, fallback to .env)
const envLocalPath = path.join(__dirname, '..', '.env.local');
const envPath = path.join(__dirname, '..', '.env');
dotenv.config({ path: envLocalPath });
if (!process.env.FIREBASE_PROJECT_ID) {
  dotenv.config({ path: envPath });
}

// Initialize Firebase Admin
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

async function fixChannelNames() {
  console.log('[FixNames] Starting channel names fix...\n');

  // Get all users
  const usersSnapshot = await adminDb.collection('users').get();

  for (const userDoc of usersSnapshot.docs) {
    const userId = userDoc.id;
    const userData = userDoc.data();

    console.log(`[FixNames] Processing user: ${userId}`);

    // Get all channels for this user
    const channelsSnapshot = await adminDb
      .collection('users')
      .doc(userId)
      .collection('channels')
      .get();

    if (channelsSnapshot.empty) {
      console.log(`  No channels found\n`);
      continue;
    }

    console.log(`  Found ${channelsSnapshot.docs.length} channels`);

    for (const channelDoc of channelsSnapshot.docs) {
      const channelData = channelDoc.data();
      const otherParticipantId = channelData.other_participant_uid;

      if (!otherParticipantId) {
        console.log(`  Channel ${channelDoc.id}: Missing other_participant_uid, skipping`);
        continue;
      }

      // Get the other participant's data
      const otherUserDoc = await adminDb.collection('users').doc(otherParticipantId).get();

      if (!otherUserDoc.exists) {
        console.log(`  Channel ${channelDoc.id}: Other participant not found, skipping`);
        continue;
      }

      const otherUserData = otherUserDoc.data();
      let correctName = otherUserData?.name || otherUserData?.displayName;

      // If no name in users collection, try to get from physios or patients collection
      if (!correctName) {
        // Try physios collection
        const physioDoc = await adminDb.collection('physios').doc(otherParticipantId).get();
        if (physioDoc.exists) {
          correctName = physioDoc.data()?.physio_name;
        }

        // If still no name, try to construct from other data
        if (!correctName) {
          const patientLinks = await adminDb
            .collection('patient_links')
            .where('patient_uid', '==', otherParticipantId)
            .limit(1)
            .get();

          if (!patientLinks.empty) {
            correctName = patientLinks.docs[0].data()?.patient_name;
          }
        }
      }

      // Fallback to generic name
      if (!correctName) {
        correctName = 'User';
      }

      const currentName = channelData.other_participant_name;

      if (currentName !== correctName) {
        console.log(`  Updating channel ${channelDoc.id}:`);
        console.log(`    Current name: "${currentName}"`);
        console.log(`    Correct name: "${correctName}"`);

        await adminDb
          .collection('users')
          .doc(userId)
          .collection('channels')
          .doc(channelDoc.id)
          .update({
            other_participant_name: correctName,
          });
      } else {
        console.log(`  Channel ${channelDoc.id}: Name already correct (${correctName})`);
      }
    }

    console.log('');
  }

  console.log('[FixNames] Channel names fix complete!');
}

fixChannelNames()
  .then(() => {
    console.log('Done!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  });
