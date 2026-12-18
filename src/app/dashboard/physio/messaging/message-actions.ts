/**
 * Enhanced Messaging Server Actions
 *
 * Server actions for sending messages with rich media attachments,
 * quick replies, and patient feedback integration.
 */

'use server';

import { adminDb, adminStorage } from '@/lib/firebase/admin';
import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import type { EnhancedMessage, Attachment, QuickReply } from '@/types/messaging';

const MESSAGES_COLLECTION = 'messages';

/**
 * Send message with attachments
 */
export async function sendMessageWithAttachments(
  channelId: string,
  senderId: string,
  senderName: string,
  recipientId: string,
  content: string,
  attachments: Attachment[],
  quickReplies?: QuickReply[]
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  try {
    console.log('[sendMessageWithAttachments] Starting...', {
      channelId,
      senderId,
      recipientId,
      contentLength: content.length,
    });

    // Generate message ID
    const messageId = adminDb.collection('_').doc().id;

    const message = {
      sender_uid: senderId,
      sender_name: senderName,
      text: content,
      attachments,
      quick_replies: quickReplies || [],
      reply_count: 0,
      reactions: [],
      is_edited: false,
      is_deleted: false,
      read_by: [],
      created_at: Timestamp.now() as any,
      updated_at: Timestamp.now() as any,
    };

    // Write message to both users' channel subcollections
    console.log('[sendMessageWithAttachments] Writing messages to both channels...');
    await Promise.all([
      adminDb
        .collection('users')
        .doc(senderId)
        .collection('channels')
        .doc(channelId)
        .collection(MESSAGES_COLLECTION)
        .doc(messageId)
        .set(message as any),
      adminDb
        .collection('users')
        .doc(recipientId)
        .collection('channels')
        .doc(channelId)
        .collection(MESSAGES_COLLECTION)
        .doc(messageId)
        .set(message as any),
    ]);

    console.log('[sendMessageWithAttachments] Messages written successfully');

    // Update channel last_message for both users
    console.log('[sendMessageWithAttachments] Updating channel metadata...');
    await Promise.all([
      adminDb
        .collection('users')
        .doc(senderId)
        .collection('channels')
        .doc(channelId)
        .update({
          last_message: content,
          last_message_at: Timestamp.now() as any,
          last_message_sender: senderName,
        }),
      adminDb
        .collection('users')
        .doc(recipientId)
        .collection('channels')
        .doc(channelId)
        .update({
          last_message: content,
          last_message_at: Timestamp.now() as any,
          last_message_sender: senderName,
        }),
    ]);

    console.log('[sendMessageWithAttachments] Channel metadata updated successfully');
    console.log('[sendMessageWithAttachments] Message sent successfully:', messageId);

    return { ok: true, messageId };
  } catch (error) {
    console.error('[sendMessageWithAttachments] Error sending message:', error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('[sendMessageWithAttachments] Error details:', errorMessage);
    return { ok: false, error: errorMessage };
  }
}

/**
 * Send quick reply
 */
export async function sendQuickReply(
  channelId: string,
  senderId: string,
  senderName: string,
  recipientId: string,
  replyButton: QuickReply,
  parentMessageId?: string
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  try {
    const messageId = adminDb.collection('_').doc().id;

    const message = {
      sender_uid: senderId,
      sender_name: senderName,
      text: replyButton.text,
      attachments: [],
      quick_replies: [],
      reply_count: 0,
      reactions: [],
      is_edited: false,
      is_deleted: false,
      read_by: [],
      created_at: Timestamp.now() as any,
      updated_at: Timestamp.now() as any,
    };

    // Write message to both users' channels
    await Promise.all([
      adminDb
        .collection('users')
        .doc(senderId)
        .collection('channels')
        .doc(channelId)
        .collection(MESSAGES_COLLECTION)
        .doc(messageId)
        .set(message as any),
      adminDb
        .collection('users')
        .doc(recipientId)
        .collection('channels')
        .doc(channelId)
        .collection(MESSAGES_COLLECTION)
        .doc(messageId)
        .set(message as any),
    ]);

    // Update channels for both users
    await Promise.all([
      adminDb
        .collection('users')
        .doc(senderId)
        .collection('channels')
        .doc(channelId)
        .update({
          last_message: replyButton.text,
          last_message_at: Timestamp.now() as any,
          last_message_sender: senderName,
        }),
      adminDb
        .collection('users')
        .doc(recipientId)
        .collection('channels')
        .doc(channelId)
        .update({
          last_message: replyButton.text,
          last_message_at: Timestamp.now() as any,
          last_message_sender: senderName,
        }),
    ]);

    // Execute quick reply action if specified
    if (replyButton.action) {
      await executeQuickReplyAction(channelId, replyButton.action, senderId);
    }

    // Update parent message reply count in both users' channels
    if (parentMessageId) {
      await Promise.all([
        adminDb
          .collection('users')
          .doc(senderId)
          .collection('channels')
          .doc(channelId)
          .collection(MESSAGES_COLLECTION)
          .doc(parentMessageId)
          .update({
            reply_count: FieldValue.increment(1),
            latest_reply_at: Timestamp.now() as any,
          }),
        adminDb
          .collection('users')
          .doc(recipientId)
          .collection('channels')
          .doc(channelId)
          .collection(MESSAGES_COLLECTION)
          .doc(parentMessageId)
          .update({
            reply_count: FieldValue.increment(1),
            latest_reply_at: Timestamp.now() as any,
          }),
      ]);
    }

    return { ok: true, messageId };
  } catch (error) {
    console.error('Error sending quick reply:', error);
    return { ok: false, error: 'Failed to send quick reply' };
  }
}

/**
 * Link patient feedback to channel
 */
export async function linkPatientFeedback(
  patientId: string,
  sessionId: string,
  channelId: string,
  physioId: string,
  feedbackData: {
    pain_level?: number;
    difficulty_level?: number;
    notes?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  try {
    // Save feedback under patient's user document
    const feedbackId = `${sessionId}_${Date.now()}`;
    const feedbackRef = adminDb
      .collection('users')
      .doc(patientId)
      .collection('patient_feedback')
      .doc(feedbackId);

    await feedbackRef.set({
      session_id: sessionId,
      pain_level: feedbackData.pain_level,
      difficulty_level: feedbackData.difficulty_level,
      notes: feedbackData.notes,
      discussion_channel_id: channelId,
      submitted_at: Timestamp.now() as any,
    });

    // Also send feedback as a message in both users' channels
    const messageId = adminDb.collection('_').doc().id;
    const messageData = {
      sender_uid: patientId,
      sender_name: 'Patient',
      text: `Session feedback: ${feedbackData.notes || 'No notes'}`,
      attachments: [
        {
          type: 'feedback',
          metadata: {
            session_id: sessionId,
            pain_level: feedbackData.pain_level,
            difficulty_level: feedbackData.difficulty_level,
          },
        },
      ],
      reply_count: 0,
      reactions: [],
      is_edited: false,
      is_deleted: false,
      read_by: [],
      created_at: Timestamp.now() as any,
      updated_at: Timestamp.now() as any,
    };

    await Promise.all([
      // Message to patient's channel
      adminDb
        .collection('users')
        .doc(patientId)
        .collection('channels')
        .doc(channelId)
        .collection(MESSAGES_COLLECTION)
        .doc(messageId)
        .set(messageData),
      // Message to physio's channel
      adminDb
        .collection('users')
        .doc(physioId)
        .collection('channels')
        .doc(channelId)
        .collection(MESSAGES_COLLECTION)
        .doc(messageId)
        .set(messageData),
    ]);

    return { ok: true };
  } catch (error) {
    console.error('Error linking patient feedback:', error);
    return { ok: false, error: 'Failed to link feedback' };
  }
}

/**
 * Initialize channels for physio's patients
 * Creates message channels for all patients assigned to this physio
 */
export async function initializePatientChannels(
  physioId: string
): Promise<{ ok: boolean; channelsCreated: number; error?: string }> {
  try {
    // Import physioPatientDocs to get the physio's patients correctly
    const { physioPatientDocs } = await import('@/lib/patients/registry');

    // Get all patients for this physio
    const patientDocs = await physioPatientDocs(physioId);

    console.log('[initializePatientChannels] Found patients:', patientDocs.length);

    let channelsCreated = 0;

    // Get physio name once
    const physioDoc = await adminDb.collection('physios').doc(physioId).get();
    const physioName = physioDoc.data()?.physio_name || 'Physiotherapist';

    // For each patient, create or ensure channel exists under both users
    for (const patientDoc of patientDocs) {
      const patientId = patientDoc.id;

      // Check if channel already exists under the physio's channels
      const existingChannel = await adminDb
        .collection('users')
        .doc(physioId)
        .collection('channels')
        .where('other_participant_uid', '==', patientId)
        .limit(1)
        .get();

      if (existingChannel.empty) {
        // Get patient name from the patient doc
        const patientName = patientDoc.data()?.name || 'Patient';

        console.log('[initializePatientChannels] Creating channel for patient:', patientName);

        // Generate a deterministic channel ID based on participant IDs
        // Sort IDs to ensure same channel ID regardless of who initiates
        const sortedIds = [patientId, physioId].sort();
        const channelId = `${sortedIds[0]}_${sortedIds[1]}`;

        const channelData = {
          created_at: Timestamp.now(),
          updated_at: Timestamp.now(),
          last_message: '',
          last_message_at: Timestamp.now(),
        };

        // Create channel under physio's user document using set with merge
        // This prevents duplicates if called multiple times in parallel
        await adminDb
          .collection('users')
          .doc(physioId)
          .collection('channels')
          .doc(channelId)
          .set(
            {
              ...channelData,
              other_participant_uid: patientId,
              other_participant_name: patientName,
              last_message_sender: '',
            },
            { merge: true }
          );

        // Create channel under patient's user document
        await adminDb
          .collection('users')
          .doc(patientId)
          .collection('channels')
          .doc(channelId)
          .set(
            {
              ...channelData,
              other_participant_uid: physioId,
              other_participant_name: physioName,
              last_message_sender: '',
            },
            { merge: true }
          );

        channelsCreated++;
      }
    }

    console.log('[initializePatientChannels] Channels created:', channelsCreated);
    return { ok: true, channelsCreated };
  } catch (error) {
    console.error('Error initializing patient channels:', error);
    return { ok: false, channelsCreated: 0, error: String(error) };
  }
}

/**
 * Upload attachment to Storage
 */
export async function uploadMessageAttachment(
  channelId: string,
  senderId: string,
  file: File
): Promise<{ ok: boolean; url?: string; thumbnailUrl?: string; error?: string }> {
  try {
    // In a real implementation, this would use FormData and handle the upload
    // For now, this is a placeholder that shows the structure

    const fileName = `${Date.now()}_${file.name}`;
    const filePath = `channels/${channelId}/attachments/${senderId}/${fileName}`;

    // TODO: Implement actual file upload to Firebase Storage
    // const bucket = adminStorage.bucket();
    // const fileUpload = bucket.file(filePath);
    // await fileUpload.save(fileBuffer);
    // const [url] = await fileUpload.getSignedUrl({ action: 'read', expires: '03-01-2500' });

    // For images/videos, generate thumbnail
    let thumbnailUrl: string | undefined;
    if (file.type.startsWith('image/') || file.type.startsWith('video/')) {
      // TODO: Generate thumbnail
      thumbnailUrl = undefined;
    }

    return {
      ok: true,
      url: filePath, // Placeholder
      thumbnailUrl,
    };
  } catch (error) {
    console.error('Error uploading attachment:', error);
    return { ok: false, error: 'Failed to upload attachment' };
  }
}

/**
 * Execute quick reply action
 */
async function executeQuickReplyAction(
  channelId: string,
  action: QuickReply['action'],
  userId: string
): Promise<void> {
  if (!action) return;

  switch (action.type) {
    case 'book_visit':
      // TODO: Trigger appointment booking flow
      console.log('Booking visit for user:', userId);
      break;

    case 'share_exercise':
      if (action.data?.exercise_id) {
        // TODO: Share exercise with patient
        console.log('Sharing exercise:', action.data.exercise_id);
      }
      break;

    case 'send_encouragement':
      // Already sent as message, no additional action needed
      break;

    default:
      console.warn('Unknown quick reply action type:', action);
  }
}
