/**
 * Rehab phase 1 (Reminder) - join requests for the practice code.
 *
 * Reminder no longer has a code of its own: a patient joins with the same
 * practice code (SMA-REHAB-001) the main dashboard and the mobile app use
 * (see src/lib/patients/physioCodes.ts). Changing a physio's access between
 * full, Reminder and both (src/shared/physioAccess.ts) never changes that
 * code - only what access a newly-approved patient receives, decided at
 * approval time (see `linkReminderJoin` in patients.ts).
 *
 * What Reminder still owns is the request a patient sends before a physio
 * can see them, since its join page - unlike the app's code entry - verifies
 * the patient's phone itself:
 *
 *   phase1_join_requests/{physioUid}_{patientUid}
 *     { physio_uid, patient_uid, patient_name, patient_phone, join_code,
 *       status: 2 pending | 0 approved | -1 rejected, requested_at, decided_at }
 *
 * A patient joins on the public page /join/reminder/{code}: they verify their
 * phone with a one-time code, which gives the Firebase Auth uid used here.
 * Approving writes to the patient's own `users` document, not here - see
 * `linkReminderJoin` in patients.ts.
 */

import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { USERS } from '@/shared/collections';
import { JOIN_STATUS } from '@/shared/status';
import { isReminderMember } from '@/shared/physioMembership';
import { getOrIssuePhysioCode, lookupCodeForLanding, type LandingCode } from '@/lib/patients/physioCodes';
import { reminderPatientId, linkReminderJoin } from './patients';

export const PHASE1_JOIN_REQUESTS = 'phase1_join_requests';

/** How long after the phone code was entered the verification still counts. */
const MAX_VERIFICATION_AGE_SECONDS = 30 * 60;

export class ReminderJoinError extends Error {}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** This physio's join code - the same one the main dashboard and the app use. */
export const getOrIssueReminderCode = getOrIssuePhysioCode;

export type ReminderLanding = LandingCode;

/** Resolve a scanned or typed code for Reminder's landing page - the practice code. */
export const lookupReminderCode = lookupCodeForLanding;

/** The patient's uid and number, from a fresh phone sign-in ID token. */
async function verifiedPhone(idToken: string): Promise<{ uid: string; phone: string }> {
  const decoded = await adminAuth.verifyIdToken(idToken).catch(() => null);
  const phone = decoded?.phone_number;
  if (!decoded || decoded.firebase?.sign_in_provider !== 'phone' || !phone) {
    throw new ReminderJoinError('Your number was not verified. Please send a new code.');
  }
  if (Date.now() / 1000 - decoded.auth_time > MAX_VERIFICATION_AGE_SECONDS) {
    throw new ReminderJoinError('That verification has expired. Please send a new code.');
  }
  return { uid: decoded.uid, phone };
}

export type JoinOutcome = 'requested' | 'already_pending' | 'already_joined';

/** A patient asks to join a physio's Reminder. */
export async function requestReminderJoin(rawCode: string, idToken: string, name: string): Promise<JoinOutcome> {
  const landing = await lookupReminderCode(rawCode);
  if (!landing) throw new ReminderJoinError('That Reminder code is not active.');
  const patientName = name.trim();
  if (!patientName) throw new ReminderJoinError('Enter your name.');
  if (patientName.length > 80) throw new ReminderJoinError('That name is too long.');

  const { uid, phone } = await verifiedPhone(idToken);
  const id = reminderPatientId(landing.physioUid, uid);
  const reqRef = adminDb.collection(PHASE1_JOIN_REQUESTS).doc(id);
  const memberRef = adminDb.collection(USERS).doc(uid);

  return adminDb.runTransaction(async (tx) => {
    const [member, req] = await Promise.all([tx.get(memberRef), tx.get(reqRef)]);
    if (isReminderMember(member.data() ?? {}, landing.physioUid)) return 'already_joined';
    if (req.exists && req.get('status') === JOIN_STATUS.pending) {
      tx.set(reqRef, { patient_name: patientName }, { merge: true });
      return 'already_pending';
    }
    // New, or asking again after being declined.
    tx.set(reqRef, {
      physio_uid: landing.physioUid,
      patient_uid: uid,
      patient_name: patientName,
      patient_phone: phone,
      join_code: landing.code,
      status: JOIN_STATUS.pending,
      requested_at: Timestamp.now(),
      decided_at: null,
    });
    return 'requested';
  });
}

export interface ReminderJoinRequest {
  patientUid: string;
  name: string;
  phone: string;
  code: string;
  requestedAt: string | null;
}

/** Waiting requests for this physio, newest first. */
export async function listReminderJoinRequests(physioUid: string): Promise<ReminderJoinRequest[]> {
  const snap = await adminDb.collection(PHASE1_JOIN_REQUESTS).where('physio_uid', '==', physioUid).get();
  return snap.docs
    .filter((d) => d.get('status') === JOIN_STATUS.pending)
    .map((d) => {
      const at = d.get('requested_at');
      return {
        patientUid: text(d.get('patient_uid')),
        name: text(d.get('patient_name')) || 'Unnamed patient',
        phone: text(d.get('patient_phone')),
        code: text(d.get('join_code')),
        requestedAt: at instanceof Timestamp ? at.toDate().toISOString() : null,
      };
    })
    .sort((a, b) => (b.requestedAt ?? '').localeCompare(a.requestedAt ?? ''));
}

/** Approve (adds them to Reminder) or decline one waiting request. Returns the patient's name. */
export async function decideReminderJoin(physioUid: string, patientUid: string, accept: boolean): Promise<string> {
  if (!patientUid || patientUid.includes('/')) throw new ReminderJoinError('That request no longer exists.');
  const id = reminderPatientId(physioUid, patientUid);
  const reqRef = adminDb.collection(PHASE1_JOIN_REQUESTS).doc(id);

  const { name, phone } = await adminDb.runTransaction(async (tx) => {
    const req = await tx.get(reqRef);
    if (!req.exists || req.get('status') !== JOIN_STATUS.pending || req.get('physio_uid') !== physioUid) {
      throw new ReminderJoinError('That request no longer exists.');
    }
    const now = Timestamp.now();
    const name = text(req.get('patient_name')) || 'That patient';
    const phone = text(req.get('patient_phone'));

    tx.update(reqRef, { status: accept ? JOIN_STATUS.approved : JOIN_STATUS.rejected, decided_at: now });
    return { name, phone };
  });

  // Outside the transaction: it merges into `users/{uid}.physios`, a
  // document this transaction never touched.
  if (accept) await linkReminderJoin(physioUid, patientUid, phone, name);

  return name;
}
