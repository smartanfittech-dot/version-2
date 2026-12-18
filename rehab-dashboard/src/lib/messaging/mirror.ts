/**
 * Messages a patient sends from the phone, brought into the physio's inbox.
 *
 * Every conversation is stored twice, once under each person:
 *
 *   users/{physioUid}/channels/{channelId}/messages/{messageId}
 *   users/{patientUid}/channels/{channelId}/messages/{messageId}
 *
 * The dashboard writes a message into both copies. The patient app writes a
 * patient's message into the PATIENT's copy only, so the physio - whose
 * Messages tab reads their own copy - never saw it. The browser cannot read
 * the patient's copy (the security rules allow only the patient), so the
 * server copies across: any message in the patient's copy that the physio's
 * copy lacks is written there with the same id and fields, and the physio's
 * conversation preview (`last_message…`) moves on to it.
 *
 * `create()` refuses an id that exists, so copying is write-once however many
 * tabs, reconnects and page loads run it.
 */

import 'server-only';

import { Timestamp, type DocumentData, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';

const ALREADY_EXISTS = 6;

const channels = (uid: string) => adminDb.collection('users').doc(uid).collection('channels');

/** The patient in a conversation: its id is the two uids, sorted, joined by `_`. */
export const otherParticipant = (channelId: string, physioUid: string) =>
  channelId.split('_').find((uid) => uid && uid !== physioUid) ?? null;

const millis = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : 0);

/** Copy these patient-side messages into the physio's copy; returns how many were new there. */
async function copyIn(physioUid: string, channelId: string, docs: QueryDocumentSnapshot<DocumentData>[]): Promise<number> {
  const physioChannel = channels(physioUid).doc(channelId);
  let copied = 0;
  let newest: DocumentData | null = null;

  for (const doc of docs) {
    const data = doc.data();
    try {
      await physioChannel.collection('messages').doc(doc.id).create(data);
      copied++;
      if (!newest || millis(data.created_at) > millis(newest.created_at)) newest = data;
    } catch (error) {
      if ((error as { code?: number }).code !== ALREADY_EXISTS) throw error;
    }
  }

  // The inbox preview follows the newest message, unless something later is already there.
  if (newest) {
    const channel = await physioChannel.get();
    if (channel.exists && millis(newest.created_at) > millis(channel.get('last_message_at'))) {
      await physioChannel.update({
        last_message: String(newest.text ?? ''),
        last_message_at: newest.created_at ?? Timestamp.now(),
        last_message_sender: String(newest.sender_name ?? ''),
      });
    }
  }
  return copied;
}

/** One-off catch-up: copy every patient message the physio's inbox is missing. Returns how many. */
export async function syncPhysioMessages(physioUid: string): Promise<number> {
  const mine = await channels(physioUid).get();
  const counts = await Promise.all(
    mine.docs.map(async (channel) => {
      const patientUid = otherParticipant(channel.id, physioUid);
      if (!patientUid) return 0;
      try {
        const theirs = await channels(patientUid).doc(channel.id).collection('messages').get();
        return await copyIn(physioUid, channel.id, theirs.docs);
      } catch (error) {
        console.error(`[messaging] could not sync ${channel.id}`, error);
        return 0;
      }
    })
  );
  return counts.reduce((a, b) => a + b, 0);
}

/**
 * Keep copying while the dashboard is open: a listener on each of the
 * physio's conversations, on the patient's side, plus one on the physio's
 * conversation list so a new patient's conversation is picked up too.
 * `onCopied` hears how many messages each pass brought in. Returns stop().
 */
export function watchPhysioMessages(physioUid: string, onCopied: (count: number) => void): () => void {
  const watching = new Map<string, () => void>();

  const watch = (channelId: string) => {
    const patientUid = otherParticipant(channelId, physioUid);
    if (!patientUid || watching.has(channelId)) return;
    const stop = channels(patientUid)
      .doc(channelId)
      .collection('messages')
      .onSnapshot(
        (snap) => {
          // The first snapshot is every message - the catch-up; after that only additions.
          const added = snap.docChanges().filter((c) => c.type === 'added').map((c) => c.doc);
          if (!added.length) return;
          copyIn(physioUid, channelId, added).then(
            (n) => n && onCopied(n),
            (error) => console.error(`[messaging] could not copy into ${channelId}`, error)
          );
        },
        (error) => console.error(`[messaging] stopped watching ${channelId}`, error)
      );
    watching.set(channelId, stop);
  };

  const stopList = channels(physioUid).onSnapshot(
    (snap) => snap.docs.forEach((d) => watch(d.id)),
    (error) => console.error('[messaging] stopped watching the conversation list', error)
  );

  return () => {
    stopList();
    for (const stop of watching.values()) stop();
    watching.clear();
  };
}
