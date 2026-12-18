/**
 * Join requests in the notification bell.
 *
 * Patients ask to join from the mobile app, which writes the request onto
 * their own `users` document - nothing on this server runs when they do. So
 * the live join-request listener (/api/join-requests/live) keeps the bell in
 * step instead: each waiting request gets a notification in
 * `users/{physioUid}/notifications`, and one that is accepted or declined has
 * its notification dismissed.
 *
 * The notification's id is fixed by the request - patient and the moment they
 * asked - so any number of open tabs, reconnects and re-runs write it once.
 * It is dated when the patient asked, so the bell lists it in order and its
 * toast fires only for a request that has just arrived.
 */

import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';

export interface WaitingRequest {
  patientUid: string;
  patientName: string;
  patientEmail: string;
  requestedAt: Timestamp | null;
}

const ALREADY_EXISTS = 6;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** One notification per request: the patient, and when they asked. */
export const joinNotificationId = (r: Pick<WaitingRequest, 'patientUid' | 'requestedAt'>) =>
  `join_${r.patientUid}_${r.requestedAt?.toMillis() ?? 0}`;

const notifications = (physioUid: string) =>
  adminDb.collection('users').doc(physioUid).collection('notifications');

/** Make sure each waiting request has its notification; ones already there are left as they are. */
export async function notifyJoinRequests(physioUid: string, waiting: WaitingRequest[]): Promise<void> {
  await Promise.all(
    waiting.map(async (r) => {
      const at = r.requestedAt ?? Timestamp.now();
      // create() refuses an existing id, which is what makes this write-once.
      await notifications(physioUid)
        .doc(joinNotificationId(r))
        .create({
          type: 'new_join_request',
          priority: 'high',
          recipient_uid: physioUid,
          recipient_role: 'physio',
          title: 'New patient join request',
          message: `${r.patientName} wants to join your practice`,
          icon: '👋',
          action_url: '/dashboard/physio/join-requests',
          action_label: 'Review request',
          metadata: {
            type: 'new_join_request',
            patient_id: r.patientUid,
            patient_name: r.patientName,
            patient_email: r.patientEmail,
            requested_at: at,
          },
          read: false,
          dismissed: false,
          created_at: at,
          expires_at: Timestamp.fromMillis(at.toMillis() + WEEK_MS),
        })
        .catch((error: { code?: number }) => {
          if (error.code !== ALREADY_EXISTS) throw error;
        });
    })
  );
}

/** A request that was accepted or declined no longer needs the physio: take it out of the bell. */
export async function dismissJoinRequests(
  physioUid: string,
  settled: Pick<WaitingRequest, 'patientUid' | 'requestedAt'>[]
): Promise<void> {
  await Promise.all(
    settled.map((r) =>
      notifications(physioUid)
        .doc(joinNotificationId(r))
        .update({ dismissed: true, dismissed_at: Timestamp.now() })
        // Never created (the request came and went while no dashboard was open): nothing to dismiss.
        .catch(() => {})
    )
  );
}
