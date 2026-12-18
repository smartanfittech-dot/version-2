/**
 * Delete Invalid Channels Script
 *
 * Removes channels that point to non-existent users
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

async function deleteInvalidChannels() {
  console.log('[DeleteInvalid] Starting invalid channels cleanup...\n');

  // Get all users
  const usersSnapshot = await adminDb.collection('users').get();
  const validUserIds = new Set(usersSnapshot.docs.map(doc => doc.id));

  console.log(`[DeleteInvalid] Found ${validUserIds.size} valid users\n`);

  let deletedCount = 0;

  for (const userDoc of usersSnapshot.docs) {
    const userId = userDoc.id;
    const userData = userDoc.data();

    console.log(`[DeleteInvalid] Checking user: ${userId} (${userData.name || 'No name'})`);

    // Get all channels for this user
    const channelsSnapshot = await adminDb
      .collection('users')
      .doc(userId)
      .collection('channels')
      .get();

    if (channelsSnapshot.empty) {
      console.log('  No channels found\n');
      continue;
    }

    console.log(`  Found ${channelsSnapshot.docs.length} channels`);

    for (const channelDoc of channelsSnapshot.docs) {
      const channelData = channelDoc.data();
      const otherParticipantId = channelData.other_participant_uid;

      if (!otherParticipantId) {
        console.log(`  Deleting channel ${channelDoc.id}: No other_participant_uid`);
        await channelDoc.ref.delete();
        deletedCount++;
        continue;
      }

      // Check if the other participant exists
      if (!validUserIds.has(otherParticipantId)) {
        console.log(`  Deleting channel ${channelDoc.id}: Other participant ${otherParticipantId} does not exist`);
        await channelDoc.ref.delete();
        deletedCount++;
      } else {
        console.log(`  Keeping channel ${channelDoc.id}: Valid (${otherParticipantId})`);
      }
    }

    console.log('');
  }

  console.log(`[DeleteInvalid] Deleted ${deletedCount} invalid channels`);
  console.log('[DeleteInvalid] Cleanup complete!');
}

deleteInvalidChannels()
  .then(() => {
    console.log('Done!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  });
