/**
 * Create Reciprocal Channels
 *
 * Creates missing channel documents under patients' user documents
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

async function createReciprocalChannels() {
  console.log('[CreateReciprocal] Creating missing reciprocal channels...\n');

  // Get all users
  const usersSnapshot = await adminDb.collection('users').get();

  let channelsCreated = 0;

  for (const userDoc of usersSnapshot.docs) {
    const userData = userDoc.data();
    const userId = userDoc.id;

    // Get all channels for this user
    const channelsSnapshot = await adminDb
      .collection('users')
      .doc(userId)
      .collection('channels')
      .get();

    if (channelsSnapshot.empty) continue;

    console.log(`\nProcessing ${userData.name || userId} (${userId})`);
    console.log(`  Has ${channelsSnapshot.docs.length} channels`);

    for (const channelDoc of channelsSnapshot.docs) {
      const channelData = channelDoc.data();
      const channelId = channelDoc.id;
      const otherParticipantId = channelData.other_participant_uid;

      if (!otherParticipantId) {
        console.log(`  Skipping channel ${channelId}: no other_participant_uid`);
        continue;
      }

      // Check if reciprocal channel exists
      const reciprocalChannelRef = adminDb
        .collection('users')
        .doc(otherParticipantId)
        .collection('channels')
        .doc(channelId);

      const reciprocalChannel = await reciprocalChannelRef.get();

      if (!reciprocalChannel.exists) {
        console.log(`  Creating reciprocal channel for ${channelData.other_participant_name}`);

        // Get the other user's name
        const otherUserDoc = await adminDb.collection('users').doc(otherParticipantId).get();
        const otherUserName = otherUserDoc.data()?.name || 'User';

        // Create reciprocal channel
        await reciprocalChannelRef.set({
          created_at: channelData.created_at,
          updated_at: channelData.updated_at,
          last_message: channelData.last_message || '',
          last_message_at: channelData.last_message_at,
          last_message_sender: channelData.last_message_sender || '',
          other_participant_uid: userId,
          other_participant_name: userData.name || otherUserName,
        });

        channelsCreated++;
        console.log(`    ✓ Created reciprocal channel`);
      } else {
        console.log(`  Reciprocal channel already exists for ${channelData.other_participant_name}`);
      }
    }
  }

  console.log(`\n[CreateReciprocal] Created ${channelsCreated} reciprocal channels`);
  console.log('[CreateReciprocal] Done!');
}

createReciprocalChannels()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  });
