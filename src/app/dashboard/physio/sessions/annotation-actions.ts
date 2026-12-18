/**
 * Video Annotation Server Actions
 *
 * Server actions for saving annotations, sending annotated clips to patients,
 * and managing message templates.
 */

'use server';

import { adminDb, adminStorage } from '@/lib/firebase/admin';
import { Timestamp } from 'firebase-admin/firestore';
import { createAnnotationSentNotification, createNewMessageNotification } from '@/lib/notifications/create';
import type { Annotation, AnnotationDraft, MessageTemplate } from '@/types/annotations';

/** Patient-physio message channels; the messaging actions use the same name. */
const CHANNELS_COLLECTION = 'channels';

const MESSAGE_TEMPLATES_COLLECTION = 'message_templates';

/**
 * Save annotation
 */
export async function saveAnnotation(
  sessionId: string,
  exerciseId: string,
  physioId: string,
  patientId: string,
  annotation: Annotation
): Promise<{ ok: boolean; error?: string }> {
  try {
    const annotationDocId = `${sessionId}_${exerciseId}`;

    // Save annotation under physio's user document
    const annotationRef = adminDb
      .collection('users')
      .doc(physioId)
      .collection('session_annotations')
      .doc(annotationDocId);

    await annotationRef.set(
      {
        session_id: sessionId,
        exercise_id: exerciseId,
        patient_id: patientId,
        physio_id: physioId,
        annotations: Timestamp.now(),
        updated_at: Timestamp.now(),
      },
      { merge: true }
    );

    return { ok: true };
  } catch (error) {
    console.error('Error saving annotation:', error);
    return { ok: false, error: 'Failed to save annotation' };
  }
}

/**
 * Send annotated clip to patient
 */
export async function sendAnnotatedClipToPatient(
  patientId: string,
  sessionId: string,
  exerciseId: string,
  annotations: Annotation[],
  message: string,
  videoUrl: string,
  thumbnailUrl?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    // Find or create channel with patient
    const channelsSnapshot = await adminDb
      .collection(CHANNELS_COLLECTION)
      .where('participant_uids', 'array-contains', patientId)
      .limit(1)
      .get();

    let channelId: string;
    if (channelsSnapshot.empty) {
      // Create new channel
      const newChannelRef = adminDb.collection(CHANNELS_COLLECTION).doc();
      await newChannelRef.set({
        participant_uids: [patientId],
        created_at: Timestamp.now(),
        updated_at: Timestamp.now(),
      });
      channelId = newChannelRef.id;
    } else {
      channelId = channelsSnapshot.docs[0].id;
    }

    // Send message with annotated clip
    const messageRef = adminDb
      .collection(CHANNELS_COLLECTION)
      .doc(channelId)
      .collection('messages')
      .doc();

    await messageRef.set({
      sender_uid: 'physio', // TODO: Get actual physio ID
      sender_name: 'Your Physiotherapist',
      content: message,
      attachments: [
        {
          type: 'annotated_clip',
          url: videoUrl,
          thumbnail_url: thumbnailUrl,
          metadata: {
            session_id: sessionId,
            exercise_id: exerciseId,
            annotations,
          },
        },
      ],
      reply_count: 0,
      read: false,
      created_at: Timestamp.now(),
    });

    // Update channel
    await adminDb
      .collection(CHANNELS_COLLECTION)
      .doc(channelId)
      .update({
        last_message: message,
        last_message_at: Timestamp.now(),
        last_message_sender: 'Your Physiotherapist',
      });

    // Mark as sent in annotation document (under physio's user doc)
    const annotationDocId = `${sessionId}_${exerciseId}`;
    await adminDb
      .collection('users')
      .doc('physio') // TODO: Get actual physio ID
      .collection('session_annotations')
      .doc(annotationDocId)
      .update({
        sent_to_patient: true,
        sent_at: Timestamp.now(),
      });

    return { ok: true };
  } catch (error) {
    console.error('Error sending annotated clip:', error);
    return { ok: false, error: 'Failed to send annotated clip' };
  }
}

/**
 * Save annotations to patient notes
 */
export async function saveAnnotationsToNotes(
  patientId: string,
  sessionId: string,
  exerciseId: string,
  notes: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const notesRef = adminDb
      .collection('users')
      .doc(patientId)
      .collection('notes')
      .doc();

    await notesRef.set({
      session_id: sessionId,
      exercise_id: exerciseId,
      content: notes,
      created_at: Timestamp.now(),
      created_by: 'physio', // TODO: Get actual physio ID
    });

    // Mark in annotation document (under physio's user doc)
    // Note: This function needs physio ID passed in to work properly
    const annotationDocId = `${sessionId}_${exerciseId}`;
    // TODO: Get actual physio ID and save under their user document
    // For now, skip this update since we don't have physio ID in this function

    return { ok: true };
  } catch (error) {
    console.error('Error saving to notes:', error);
    return { ok: false, error: 'Failed to save to notes' };
  }
}

/**
 * Get message templates
 */
export async function getMessageTemplates(
  workspaceId: string
): Promise<{ ok: boolean; data?: MessageTemplate[]; error?: string }> {
  try {
    const templatesSnapshot = await adminDb
      .collection(MESSAGE_TEMPLATES_COLLECTION)
      .where('workspace_id', '==', workspaceId)
      .orderBy('usage_count', 'desc')
      .get();

    const templates = templatesSnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as MessageTemplate[];

    return { ok: true, data: templates };
  } catch (error) {
    console.error('Error getting message templates:', error);
    return { ok: false, error: 'Failed to get message templates' };
  }
}

/**
 * Increment template usage count
 */
export async function incrementTemplateUsage(
  templateId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    await adminDb
      .collection(MESSAGE_TEMPLATES_COLLECTION)
      .doc(templateId)
      .update({
        usage_count: Timestamp.now(),
      });

    return { ok: true };
  } catch (error) {
    console.error('Error incrementing template usage:', error);
    return { ok: false, error: 'Failed to update template' };
  }
}

/**
 * Get session annotations
 */
export async function getSessionAnnotations(
  sessionId: string,
  exerciseId: string,
  physioId: string
): Promise<{ ok: boolean; data?: Annotation[]; error?: string }> {
  try {
    const annotationDocId = `${sessionId}_${exerciseId}`;
    const annotationDoc = await adminDb
      .collection('users')
      .doc(physioId)
      .collection('session_annotations')
      .doc(annotationDocId)
      .get();

    if (!annotationDoc.exists) {
      return { ok: true, data: [] };
    }

    const data = annotationDoc.data();
    const annotations = (data?.annotations || []) as Annotation[];

    return { ok: true, data: annotations };
  } catch (error) {
    console.error('Error getting session annotations:', error);
    return { ok: false, error: 'Failed to get annotations' };
  }
}

/**
 * Send annotated frame to patient
 * Uploads the composite image (captured frame + annotations) to Storage and sends as message
 */
export async function sendAnnotatedFrame(
  patientId: string,
  sessionId: string,
  exerciseId: string,
  imageDataUrl: string,
  message: string,
  drafts: AnnotationDraft[],
  saveToNotes: boolean,
  /** Also raise an in-app notification on the patient's phone. */
  notifyPatient = false
): Promise<{ ok: boolean; error?: string }> {
  try {
    // Get current user (physio) from session
    const { getCurrentUser } = await import('@/lib/auth/session');
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return { ok: false, error: 'Not authenticated' };
    }

    const physioId = currentUser.uid;
    const physioName = currentUser.name || 'Physiotherapist';

    // Needed for the channel (if new) and for the physio's own "sent" notification either way.
    const patientDoc = await adminDb.collection('users').doc(patientId).get();
    const patientName = patientDoc.data()?.name || 'Patient';

    // The browser draws; who drew it and when is stamped here, from the session.
    const drawnAt = Timestamp.now();
    const annotations = drafts.map((a) => ({ ...a, created_by: physioId, created_at: drawnAt }));

    console.log('[sendAnnotatedFrame] Sending from', physioName, 'to patient', patientId);

    // Convert base64 to buffer
    const base64Data = imageDataUrl.replace(/^data:image\/\w+;base64,/, '');
    if (!base64Data) {
      return { ok: false, error: 'No annotated frame was captured.' };
    }
    const buffer = Buffer.from(base64Data, 'base64');

    // Upload to Storage
    const timestamp = Date.now();
    const fileName = `${sessionId}_${exerciseId}_${timestamp}.png`;
    const filePath = `sessions/${patientId}/${sessionId}/annotated/${fileName}`;

    const bucket = adminStorage.bucket();
    const file = bucket.file(filePath);

    await file.save(buffer, {
      metadata: {
        contentType: 'image/png',
        metadata: {
          sessionId,
          exerciseId,
          annotatedBy: physioId,
        },
      },
    });

    // Get public URL
    const [url] = await file.getSignedUrl({
      action: 'read',
      expires: '01-01-2100',
    });

    // Find or create channel with patient under physio's channels
    const channelsSnapshot = await adminDb
      .collection('users')
      .doc(physioId)
      .collection('channels')
      .where('other_participant_uid', '==', patientId)
      .limit(1)
      .get();

    let channelId: string;
    if (channelsSnapshot.empty) {
      // Generate deterministic channel ID based on participant IDs
      const sortedIds = [patientId, physioId].sort();
      channelId = `${sortedIds[0]}_${sortedIds[1]}`;

      const channelData = {
        created_at: Timestamp.now(),
        updated_at: Timestamp.now(),
        last_message: '',
        last_message_at: Timestamp.now(),
        last_message_sender: '',
      };

      await Promise.all([
        adminDb
          .collection('users')
          .doc(physioId)
          .collection('channels')
          .doc(channelId)
          .set(
            {
              ...channelData,
              other_participant_uid: patientId,
              other_participant_name: patientName,
            },
            { merge: true }
          ),
        adminDb
          .collection('users')
          .doc(patientId)
          .collection('channels')
          .doc(channelId)
          .set(
            {
              ...channelData,
              other_participant_uid: physioId,
              other_participant_name: physioName,
            },
            { merge: true }
          ),
      ]);
    } else {
      channelId = channelsSnapshot.docs[0].id;
    }

    // Send message with annotated frame to both users' channels
    const messageId = adminDb.collection('_').doc().id;
    const messageData = {
      sender_uid: physioId,
      sender_name: physioName,
      text: message,
      attachments: [
        {
          id: messageId,
          type: 'annotated_clip',
          url: url,
          thumbnail_url: url,
          uploaded_at: Timestamp.now(),
          metadata: {
            session_id: sessionId,
            exercise_id: exerciseId,
            exercise_name: exerciseId,
            duration_ms: 0,
            annotations,
          },
        },
      ],
      reply_count: 0,
      reactions: [],
      is_edited: false,
      is_deleted: false,
      read_by: [],
      created_at: Timestamp.now(),
      updated_at: Timestamp.now(),
    };

    await Promise.all([
      // Message to physio's channel
      adminDb
        .collection('users')
        .doc(physioId)
        .collection('channels')
        .doc(channelId)
        .collection('messages')
        .doc(messageId)
        .set(messageData),
      // Message to patient's channel
      adminDb
        .collection('users')
        .doc(patientId)
        .collection('channels')
        .doc(channelId)
        .collection('messages')
        .doc(messageId)
        .set(messageData),
      // Update physio's channel
      adminDb
        .collection('users')
        .doc(physioId)
        .collection('channels')
        .doc(channelId)
        .update({
          last_message: message,
          last_message_at: Timestamp.now(),
          last_message_sender: physioName,
        }),
      // Update patient's channel
      adminDb
        .collection('users')
        .doc(patientId)
        .collection('channels')
        .doc(channelId)
        .update({
          last_message: message,
          last_message_at: Timestamp.now(),
          last_message_sender: physioName,
        }),
    ]);

    // Save annotation record under physio's user document
    const annotationDocId = `${sessionId}_${exerciseId}`;
    await adminDb
      .collection('users')
      .doc(physioId)
      .collection('session_annotations')
      .doc(annotationDocId)
      .set(
        {
          session_id: sessionId,
          exercise_id: exerciseId,
          patient_id: patientId,
          physio_id: physioId,
          annotations: annotations,
          custom_message: message,
          sent_to_patient: true,
          sent_at: Timestamp.now(),
          saved_to_notes: saveToNotes,
          image_url: url,
        },
        { merge: true }
      );

    // Save to notes if requested
    if (saveToNotes) {
      await saveAnnotationsToNotes(patientId, sessionId, exerciseId, message);
    }

    // The message is already sent; a failed notification must not undo that.
    if (notifyPatient) {
      try {
        await createNewMessageNotification(patientId, 'patient', channelId, physioId, physioName, message, true);
      } catch (error) {
        console.error('[sendAnnotatedFrame] could not notify the patient', error);
      }
    }

    // The composer's own toast self-dismisses after a few seconds; this is
    // what lets the physio find "yes, that reached Priya" again later, from
    // their own notification bell.
    try {
      await createAnnotationSentNotification(physioId, patientId, patientName, sessionId, exerciseId);
    } catch (error) {
      console.error('[sendAnnotatedFrame] could not record the sent-confirmation notification', error);
    }

    return { ok: true };
  } catch (error) {
    console.error('Error sending annotated frame:', error);
    return { ok: false, error: String(error) };
  }
}
