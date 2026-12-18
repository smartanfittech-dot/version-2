/**
 * Smartan Rehab - Inviting physiotherapists
 *
 * Editing, removing, and re-sending a password link for physiotherapists who
 * have ALREADY joined.
 *
 * Inviting someone new lives in ./invitations - that flow records an
 * invitation and creates nothing until the invitee accepts. This module only
 * deals with accounts that already exist.
 *
 * The role comes from the /physios/{uid} record - there is no separate step to
 * grant it, and nothing to forget.
 */

import 'server-only';

import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { JOIN_CODES } from '@/shared/collections';

import { canUseFull, canUseReminder, toAccess, type PhysioAccess } from '@/shared/physioAccess';
import { getOrIssueReminderCode } from '@/lib/phase1/joinCodes';

export class PhysioError extends Error {}

export interface PhysioDraft {
  name: string;
  email: string;
  /** Optional. When absent, they are emailed a link to choose their own. */
  password?: string;
  /** Entered by hand; there is no clinics collection behind this yet. */
  clinic?: string;
  specialization?: string;
  /**
   * Entered by hand. Left blank, the roster shows the real number of patients
   * assigned to them instead - which cannot drift.
   */
  caseload?: number | null;
  /** Which app(s) the admin gives them - see src/shared/physioAccess.ts. */
  access?: PhysioAccess;
}

export interface PhysioInviteResult {
  uid: string;
  /** False when the account exists but the invitation email did not go out. */
  emailSent: boolean;
  message: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Ask Firebase to email a password link.
 *
 * The Admin SDK can only *generate* such a link, not deliver it, so this calls
 * the Identity Toolkit endpoint the client SDK uses - which makes Firebase
 * send the message with its own templates and sender.
 */
async function sendPasswordEmail(email: string): Promise<boolean> {
  const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!key) {
    console.error('[physio-invite] NEXT_PUBLIC_FIREBASE_API_KEY is missing; no email sent.');
    return false;
  }

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${key}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestType: 'PASSWORD_RESET', email }),
      }
    );

    if (!response.ok) {
      console.error('[physio-invite] Firebase refused to send the email', await response.json());
      return false;
    }
    return true;
  } catch (error) {
    console.error('[physio-invite] could not reach Firebase to send the email', error);
    return false;
  }
}


/** Edit a physiotherapist's details. Their email is fixed: it is their login. */
export async function updatePhysio(uid: string, draft: PhysioDraft): Promise<void> {
  const name = draft.name.trim();
  if (!name) throw new PhysioError('Enter the physiotherapist’s name.');

  const ref = adminDb.collection('physios').doc(uid);
  const before = await ref.get();
  if (!before.exists) throw new PhysioError('That physiotherapist no longer exists.');
  const wasFull = canUseFull(toAccess(before.get('app_access')));

  await ref.set(
    {
      physio_name: name,
      physio_clinic: draft.clinic?.trim() ?? '',
      physio_specialization: draft.specialization?.trim() ?? '',
      physio_caseload: draft.caseload ?? null,
      // Only when the form says; leaving it out must not reset someone to full access.
      ...(draft.access ? { app_access: toAccess(draft.access) } : {}),
      // Upgraded from Reminder-only to the full dashboard: greet them with a
      // one-time banner the next time they open it (see consumeFullAccessWelcome).
      ...(draft.access && toAccess(draft.access) === 'full' && !wasFull
        ? { full_access_welcome_pending: true }
        : {}),
    },
    { merge: true }
  );
  // A newly granted Reminder has its join code ready the next time they open it.
  if (draft.access && canUseReminder(toAccess(draft.access))) await getOrIssueReminderCode(uid).catch(() => {});
  await adminAuth.updateUser(uid, { displayName: name }).catch(() => {});
}

/**
 * Remove a physiotherapist from the team.
 *
 * Deleting the record removes their access immediately, because the role is
 * resolved from it on every request. The Firebase account is disabled rather
 * than deleted, so the uid stays taken and their history is not orphaned.
 *
 * Their practice code is retired in the same breath. Left active it outlives
 * the employment: the QR printed on the clinic wall still resolves, the rules
 * still let the app file a join request against it, and nothing ever shows
 * that request to anyone - `listPhysioJoinRequests` is keyed on a
 * `physio_uid` that can no longer sign in. The patient is told they have
 * joined and then waits indefinitely.
 */
export async function removePhysio(uid: string): Promise<void> {
  const ref = adminDb.collection('physios').doc(uid);
  const physio = await ref.get();
  if (!physio.exists) throw new PhysioError('That physiotherapist no longer exists.');

  // Read the code before the record goes: `physios/{uid}.join_code` is the
  // only pointer we hold to the join_codes document.
  const joinCode = String(physio.get('join_code') ?? '');

  // Unassign their patients first; a dangling physioId renders as "Unassigned"
  // and would quietly hide those patients from every caseload.
  const assigned = await adminDb.collection('users').where('physio_uid', '==', uid).get();
  if (!assigned.empty || joinCode) {
    const batch = adminDb.batch();
    assigned.docs.forEach((doc) => batch.update(doc.ref, { physio_uid: null }));
    if (joinCode) {
      /*
       * Retired, not deleted. The document is the record of who joined with
       * which code, and deleting it would take that history with it.
       * `lookupCodeForLanding` and the app both treat `active !== true` as an
       * unknown code, so retiring is enough to close the route. A merging set
       * rather than an update so a code document that has somehow already
       * gone cannot fail the batch and strand the patients above it.
       */
      batch.set(adminDb.collection(JOIN_CODES).doc(joinCode), { active: false }, { merge: true });
    }
    await batch.commit();
  }

  await ref.delete();
  await adminAuth.updateUser(uid, { disabled: true }).catch(() => {});
}

/** Email the set-password link again. */
export async function resendPhysioInvite(uid: string): Promise<PhysioInviteResult> {
  const doc = await adminDb.collection('physios').doc(uid).get();
  if (!doc.exists) throw new PhysioError('That physiotherapist no longer exists.');

  const email = String(doc.data()?.physio_email ?? '');
  if (!email) throw new PhysioError('That physiotherapist has no email address to send to.');

  const emailSent = await sendPasswordEmail(email);
  return {
    uid,
    emailSent,
    message: emailSent
      ? `Invitation resent to ${email}.`
      : 'The invitation email could not be sent. Please try again.',
  };
}
