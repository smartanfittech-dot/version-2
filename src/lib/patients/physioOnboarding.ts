/**
 * Smartan Rehab - patients joining a physiotherapist.
 *
 * A patient enters a practice code in the mobile app, which appends to the
 * `physios` array on their OWN `users` document - the same shape `doctors`
 * has always used there:
 *
 *   physios: [{ physio_uid, join_code, status, requested_at }, ...]
 *   physio_uids: [physio_uid, ...]    flat companion, kept by the app
 *
 * where status is 2 pending, 0 approved, -1 rejected. An approved entry IS the
 * membership - approving writes no separate `physio_uid`; see
 * `src/shared/physioMembership.ts` for how the caseload reads it.
 *
 * Firestore cannot query inside an array of maps, which is why `physio_uids`
 * exists: `array-contains` on it uses an automatic single-field index, so
 * finding "who is waiting for me" costs one small query rather than a scan of
 * every patient in the system. The status filter then happens in memory over
 * that handful of documents.
 *
 * `users` is owned by the mobile app. The dashboard rewrites only the one
 * array entry that belongs to the deciding physiotherapist, inside a
 * transaction, so a decision cannot clobber a change the app made a moment
 * earlier.
 */

import 'server-only';

import { cache } from 'react';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { USERS } from '@/shared/collections';
import { JOIN_STATUS } from '@/shared/status';
import { dismissJoinRequests } from '@/lib/notifications/joinRequests';
import { getPhysioAccess } from '@/lib/physios/access';
import { mergeAccess, type LinkAccess } from '@/shared/physioMembership';

export class PhysioOnboardingError extends Error {}

/**
 * Same message whether the patient is missing, belongs to another
 * physiotherapist, or has already been decided - so a uid cannot be probed for
 * existence.
 */
const GONE = 'That request no longer exists.';

/** One entry in the patient's `physios` array, as the app writes it. */
interface PhysioLink {
  physio_uid?: string;
  join_code?: string;
  status?: number;
  requested_at?: { toDate?: () => Date };
  access?: string;
}

export interface PhysioJoinRequest {
  patientUid: string;
  patientName: string;
  patientEmail: string;
  code: string;
  createdAt: string | null;
}

function linksOf(data: Record<string, unknown>): PhysioLink[] {
  return Array.isArray(data.physios) ? (data.physios as PhysioLink[]) : [];
}

function linkFor(data: Record<string, unknown>, physioUid: string): PhysioLink | null {
  return linksOf(data).find((l) => l.physio_uid === physioUid) ?? null;
}

/** This patient's waiting request to this physiotherapist, as the bell names it; null when none is waiting. */
export function waitingRequestOf(
  patientUid: string,
  data: Record<string, unknown>,
  physioUid: string
): { patientUid: string; patientName: string; patientEmail: string; code: string; requestedAt: Timestamp | null } | null {
  const link = linkFor(data, physioUid);
  if (link?.status !== JOIN_STATUS.pending) return null;
  const at = link.requested_at as unknown;
  return {
    patientUid,
    patientName: String(data.name ?? data.email ?? 'A patient'),
    patientEmail: String(data.email ?? ''),
    code: String(link.join_code ?? ''),
    requestedAt: at instanceof Timestamp ? at : null,
  };
}

/** Every patient linked to this physiotherapist at any status - what the pending ones are filtered from. */
export const joinRequestCandidates = (physioUid: string) =>
  adminDb.collection(USERS).where('physio_uids', 'array-contains', physioUid);

/**
 * Patients who have asked for this physiotherapist and are still waiting.
 *
 * `array-contains` needs no composite index. It matches every patient linked to
 * this physiotherapist at any status, which is at most their caseload plus a
 * few, so filtering to `pending` in memory is cheap and - unlike a `where`
 * clause on a field inside the array, which Firestore cannot express - correct.
 */
export const listPhysioJoinRequests = cache(async function listPhysioJoinRequests(
  physioUid: string,
  limit = 20
): Promise<PhysioJoinRequest[]> {
  const take = Math.min(Math.max(1, limit), 100);

  const snap = await adminDb
    .collection(USERS)
    .where('physio_uids', 'array-contains', physioUid)
    .get();

  return snap.docs
    .flatMap((doc) => {
      const link = linkFor(doc.data(), physioUid);
      if (!link || link.status !== JOIN_STATUS.pending) return [];

      return [
        {
          patientUid: doc.id,
          patientName: String(doc.get('name') ?? doc.get('email') ?? 'Unnamed patient'),
          patientEmail: String(doc.get('email') ?? ''),
          code: String(link.join_code ?? ''),
          createdAt: link.requested_at?.toDate
            ? link.requested_at.toDate().toISOString()
            : null,
        },
      ];
    })
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    .slice(0, take);
});

/**
 * Decide one request, inside a transaction.
 *
 * The array is rewritten rather than patched, because Firestore cannot update
 * one map inside an array in place. That makes this a read-modify-write, so it
 * runs in a transaction: without one, a decision would overwrite any entry the
 * app appended between our read and our write - silently losing a request the
 * patient believes they sent.
 */
async function decide(
  physioUid: string,
  patientUid: string,
  status: number
): Promise<string> {
  const ref = adminDb.collection(USERS).doc(patientUid);
  /** When the decided request was made - which names its bell notification. */
  let requestedAt: Timestamp | null = null;
  // Only an approval grants access, and it grants whatever this physio has -
  // a Reminder-only physio approving must not hand out full-dashboard access
  // nobody on their side can see.
  const grantedAccess = status === JOIN_STATUS.approved ? await getPhysioAccess(physioUid) : null;

  const name = await adminDb.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw new PhysioOnboardingError(GONE);

    const data = doc.data() ?? {};
    const link = linkFor(data, physioUid);

    // Deciding an already-decided request would overwrite the first decision -
    // re-approving someone a physiotherapist declined, and nobody would notice
    // until the patient turned up.
    if (!link || link.status !== JOIN_STATUS.pending) {
      throw new PhysioOnboardingError(GONE);
    }
    const at = link.requested_at as unknown;
    requestedAt = at instanceof Timestamp ? at : null;

    tx.set(
      ref,
      {
        physios: linksOf(data).map((l) =>
          l.physio_uid === physioUid
            ? {
                ...l,
                status,
                ...(grantedAccess
                  ? { access: mergeAccess(l.access as LinkAccess | undefined, grantedAccess) }
                  : {}),
              }
            : l
        ),
        // Keep the flat companion honest: it is what the caseload query reads.
        physio_uids: FieldValue.arrayUnion(physioUid),
        updated_at: Timestamp.now(),
      },
      { merge: true }
    );

    return String(data.name ?? data.email ?? 'That patient');
  });

  // Decided, so it leaves the bell - here as well as from the live listener,
  // which may have no dashboard open to run in. Never fails the decision.
  await dismissJoinRequests(physioUid, [{ patientUid, requestedAt }]).catch(() => {});
  return name;
}

export const approvePhysioJoinRequest = (physioUid: string, patientUid: string) =>
  decide(physioUid, patientUid, JOIN_STATUS.approved);

export const rejectPhysioJoinRequest = (physioUid: string, patientUid: string) =>
  decide(physioUid, patientUid, JOIN_STATUS.rejected);
