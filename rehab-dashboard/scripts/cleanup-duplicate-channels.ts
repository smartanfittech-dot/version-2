/**
 * Cleanup Duplicate Channels Script
 *
 * Removes duplicate channels and consolidates messages into deterministic channel IDs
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

async function cleanupDuplicateChannels(physioId: string) {
  console.log('[Cleanup] Starting duplicate channel cleanup for physio:', physioId);

  // Get all channels for this physio
  const channelsSnapshot = await adminDb
    .collection('users')
    .doc(physioId)
    .collection('channels')
    .get();

  console.log('[Cleanup] Found', channelsSnapshot.docs.length, 'channels');

  // Group channels by other_participant_uid
  const channelsByPatient: Record<string, any[]> = {};

  for (const doc of channelsSnapshot.docs) {
    const data = doc.data();
    const patientId = data.other_participant_uid;

    if (!channelsByPatient[patientId]) {
      channelsByPatient[patientId] = [];
    }

    channelsByPatient[patientId].push({
      id: doc.id,
      ...data,
    });
  }

  // For each patient, keep only the deterministic channel and delete others
  for (const [patientId, channels] of Object.entries(channelsByPatient)) {
    if (channels.length <= 1) {
      console.log(`[Cleanup] Patient ${patientId}: only 1 channel, skipping`);
      continue;
    }

    console.log(`[Cleanup] Patient ${patientId}: found ${channels.length} duplicate channels`);

    // Calculate deterministic channel ID
    const sortedIds = [patientId, physioId].sort();
    const correctChannelId = `${sortedIds[0]}_${sortedIds[1]}`;

    console.log(`[Cleanup] Correct channel ID: ${correctChannelId}`);

    // Find if deterministic channel exists
    const hasCorrectChannel = channels.some((c) => c.id === correctChannelId);

    if (!hasCorrectChannel) {
      // Create the correct channel with data from the first duplicate
      const firstChannel = channels[0];
      await adminDb
        .collection('users')
        .doc(physioId)
        .collection('channels')
        .doc(correctChannelId)
        .set({
          created_at: firstChannel.created_at,
          updated_at: firstChannel.updated_at,
          last_message: firstChannel.last_message || '',
          last_message_at: firstChannel.last_message_at,
          last_message_sender: firstChannel.last_message_sender || '',
          other_participant_uid: patientId,
          other_participant_name: firstChannel.other_participant_name,
        });

      // Also create under patient's user doc
      await adminDb
        .collection('users')
        .doc(patientId)
        .collection('channels')
        .doc(correctChannelId)
        .set({
          created_at: firstChannel.created_at,
          updated_at: firstChannel.updated_at,
          last_message: firstChannel.last_message || '',
          last_message_at: firstChannel.last_message_at,
          last_message_sender: firstChannel.last_message_sender || '',
          other_participant_uid: physioId,
          other_participant_name: 'Physiotherapist', // TODO: Get actual name
        });

      console.log(`[Cleanup] Created correct channel: ${correctChannelId}`);
    }

    // Delete all duplicate channels (except the correct one)
    for (const channel of channels) {
      if (channel.id !== correctChannelId) {
        console.log(`[Cleanup] Deleting duplicate channel: ${channel.id}`);

        // Delete from physio's channels
        await adminDb
          .collection('users')
          .doc(physioId)
          .collection('channels')
          .doc(channel.id)
          .delete();

        // Delete from patient's channels
        await adminDb
          .collection('users')
          .doc(patientId)
          .collection('channels')
          .doc(channel.id)
          .delete();
      }
    }
  }

  console.log('[Cleanup] Cleanup complete!');
}

async function cleanupAllUsers() {
  console.log('[Cleanup] Starting cleanup for all users...');

  // Get all users who have channels
  const usersSnapshot = await adminDb.collection('users').get();

  let totalCleaned = 0;

  for (const userDoc of usersSnapshot.docs) {
    const channelsSnapshot = await adminDb
      .collection('users')
      .doc(userDoc.id)
      .collection('channels')
      .get();

    if (channelsSnapshot.empty) continue;

    console.log(`\n[Cleanup] Processing user: ${userDoc.id} (${channelsSnapshot.docs.length} channels)`);

    await cleanupDuplicateChannels(userDoc.id);
    totalCleaned++;
  }

  console.log(`\n[Cleanup] Cleaned up channels for ${totalCleaned} users`);
}

// Run cleanup
const physioId = process.argv[2];

if (physioId === '--all') {
  cleanupAllUsers()
    .then(() => {
      console.log('Done!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Error:', error);
      process.exit(1);
    });
} else if (physioId) {
  cleanupDuplicateChannels(physioId)
    .then(() => {
      console.log('Done!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Error:', error);
      process.exit(1);
    });
} else {
  console.error('Usage: tsx scripts/cleanup-duplicate-channels.ts <physioId>');
  console.error('   or: tsx scripts/cleanup-duplicate-channels.ts --all');
  process.exit(1);
}
