'use server';

/**
 * Lets a physiotherapist send a patient's own weekly progress report
 * straight into their existing message channel, from the Progress tab's
 * "Share with patient" button - rather than only being able to copy a link.
 */

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { requireRole } from '@/lib/data/scope';
import { canReviewPatient } from '@/lib/sessions/records';
import { getPatient } from '@/lib/patients/registry';
import { sendMessageWithAttachments } from '@/app/dashboard/physio/messaging/message-actions';

/** The physio's channel with this patient, found or created (see `initializePatientChannels`'s per-pair version of this). */
async function channelWith(physioUid: string, physioName: string, patientId: string, patientName: string): Promise<string> {
  const existing = await adminDb
    .collection('users')
    .doc(physioUid)
    .collection('channels')
    .where('other_participant_uid', '==', patientId)
    .limit(1)
    .get();
  if (!existing.empty) return existing.docs[0].id;

  const [a, b] = [physioUid, patientId].sort();
  const channelId = `${a}_${b}`;
  const base = { created_at: Timestamp.now(), updated_at: Timestamp.now(), last_message: '', last_message_sender: '' };
  await Promise.all([
    adminDb
      .collection('users')
      .doc(physioUid)
      .collection('channels')
      .doc(channelId)
      .set({ ...base, other_participant_uid: patientId, other_participant_name: patientName }, { merge: true }),
    adminDb
      .collection('users')
      .doc(patientId)
      .collection('channels')
      .doc(channelId)
      .set({ ...base, other_participant_uid: physioUid, other_participant_name: physioName }, { merge: true }),
  ]);
  return channelId;
}

export async function shareProgressWithPatientAction(
  patientId: string,
  text: string
): Promise<{ ok: boolean; message: string }> {
  const user = await requireRole('doctor', 'physio');

  if (!(await canReviewPatient(user, patientId))) {
    return { ok: false, message: 'You do not have access to this patient.' };
  }

  const patient = await getPatient(patientId);
  if (!patient) return { ok: false, message: 'That patient no longer exists.' };

  try {
    const physioName = user.name || 'Your physiotherapist';
    const channelId = await channelWith(user.uid, physioName, patientId, patient.name || 'Patient');
    const result = await sendMessageWithAttachments(channelId, user.uid, physioName, patientId, text, []);
    if (!result.ok) return { ok: false, message: 'Could not send the message. Please try again.' };
    return { ok: true, message: 'Shared with the patient.' };
  } catch (error) {
    console.error('[share-progress] could not share with patient', error);
    return { ok: false, message: 'Could not send the message. Please try again.' };
  }
}
