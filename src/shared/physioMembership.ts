/**
 * Smartan Rehab - whose patient is this, and with what access?
 *
 * The one rule for "is this patient on this physiotherapist's caseload" (the
 * full dashboard) or "in this physiotherapist's Reminder", read from the
 * patient's own `users` document. Every caseload query, Reminder query,
 * access check and name lookup goes through here, so they cannot disagree.
 *
 * Two generations of patient live side by side:
 *
 * - Joined with a practice or Reminder code, or added by the physio: an entry
 *   in the `physios` array, approved when its status is 0. Approving writes
 *   nothing else - the entry itself is the membership, and the app already
 *   reads it.
 * - Assigned before practice codes existed, or by a doctor: a `physio_uid`
 *   field. Where it is present - even as null, which is a deliberate
 *   unassignment - it decides, so a doctor's reassignment still wins over an
 *   older approved entry. This generation predates Reminder, so it always
 *   means full access.
 *
 * Each `physios[]` entry also carries `access`: 'full' (the main dashboard),
 * 'reminder' (the Reminder app only) or 'both'. An entry with no `access` at
 * all predates the field and means 'full', the only access that existed
 * before Reminder did.
 *
 * Pure and dependency-free, so it runs in the tests as well as on the server.
 */

import { JOIN_STATUS } from './status.ts';

type Data = Record<string, unknown>;

export type LinkAccess = 'full' | 'reminder' | 'both';

export interface Link {
  physio_uid?: unknown;
  status?: unknown;
  access?: unknown;
}

function linksOf(data: Data): Link[] {
  return Array.isArray(data.physios) ? (data.physios as Link[]) : [];
}

/** An entry's access, defaulting absence to 'full' (it predates the field). */
export function accessOf(link: Link | undefined | null): LinkAccess {
  return link?.access === 'reminder' || link?.access === 'both' ? link.access : 'full';
}

/** Combine what an entry already grants with what it is about to grant. */
export function mergeAccess(current: LinkAccess | undefined, next: LinkAccess): LinkAccess {
  if (!current || current === next) return next;
  return 'both';
}

/** Whether the document carries an assignment in `physio_uid`, including null. */
function hasAssignment(data: Data): boolean {
  return data.physio_uid !== undefined;
}

/** Whether this patient is on `physioUid`'s caseload (full dashboard access). */
export function isPhysioPatient(data: Data, physioUid: string): boolean {
  if (!physioUid) return false;
  const link = linksOf(data).find((l) => l.physio_uid === physioUid);

  if (hasAssignment(data)) {
    // `physio_uid` alone is not membership: a pending or rejected entry for
    // the same physiotherapist still keeps them off the caseload.
    return data.physio_uid === physioUid && (!link || (link.status === JOIN_STATUS.approved && accessOf(link) !== 'reminder'));
  }

  return !!link && link.status === JOIN_STATUS.approved && accessOf(link) !== 'reminder';
}

/** Whether this patient is in `physioUid`'s Reminder. */
export function isReminderMember(data: Data, physioUid: string): boolean {
  if (!physioUid) return false;
  const link = linksOf(data).find((l) => l.physio_uid === physioUid);
  return !!link && link.status === JOIN_STATUS.approved && accessOf(link) !== 'full';
}

/**
 * The physiotherapist this patient is with, or null.
 *
 * `physio_uid` where present; otherwise the first approved entry.
 */
export function currentPhysioUid(data: Data): string | null {
  if (hasAssignment(data)) {
    return typeof data.physio_uid === 'string' && data.physio_uid ? data.physio_uid : null;
  }

  const approved = linksOf(data).find((l) => l.status === JOIN_STATUS.approved);
  return typeof approved?.physio_uid === 'string' && approved.physio_uid ? approved.physio_uid : null;
}
