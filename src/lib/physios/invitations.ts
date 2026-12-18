/**
 * Smartan Rehab - physiotherapist invitations.
 *
 * Modelled on the org-admin service's invitation flow
 * (webapps-middleware/routes/invitations.js), with one collection per concern:
 *
 *   /physio_invitations/{id}   the invitation itself
 *   /physios/{uid}             the role record, created only on acceptance
 *
 * Nothing is created in Auth when the invitation is sent. That is the whole
 * point of the model: a mistyped address costs an expired invitation rather
 * than an orphaned account that still grants the physio role. The account and
 * the /physios record appear together, at accept time, once the invitee has
 * proved they control the mailbox by opening the link.
 *
 * Statuses are pending -> accepted | revoked | expired. Revoking is a status
 * change, never a delete, so "who was invited and what happened" stays
 * answerable after the fact.
 */

import 'server-only';

import { randomBytes } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { appUrl, sendEmail } from '@/lib/email/resend';
import { getOrIssuePhysioCode } from '@/lib/patients/physioCodes';
import { getOrIssueReminderCode } from '@/lib/phase1/joinCodes';
import { ACCESS_LABELS, canUseFull, canUseReminder, toAccess, type PhysioAccess } from '@/shared/physioAccess';

export const PHYSIO_INVITATIONS = 'physio_invitations';

export class InvitationError extends Error {}

/** How long a link stays usable, matching the reference service. */
const EXPIRY_HOURS = 24;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface PhysioInvitation {
  id: string;
  email: string;
  name: string;
  clinic: string;
  specialization: string;
  /** The app(s) the admin is giving them; copied onto their physio record on accept. */
  access: PhysioAccess;
  status: InvitationStatus;
  invitedByEmail: string;
  createdAt: string | null;
  expiresAt: string | null;
  acceptedAt: string | null;
}

export interface InvitationDraft {
  name: string;
  email: string;
  clinic?: string;
  specialization?: string;
  access?: PhysioAccess;
}

/** 256 bits of entropy, hex encoded - unguessable, and URL-safe as-is. */
function generateToken(): string {
  return randomBytes(32).toString('hex');
}

function expiryFromNow(): Date {
  const expiry = new Date();
  expiry.setHours(expiry.getHours() + EXPIRY_HOURS);
  return expiry;
}

const iso = (value: unknown): string | null =>
  value instanceof Timestamp ? value.toDate().toISOString() : null;

function toInvitation(id: string, d: Record<string, unknown>): PhysioInvitation {
  return {
    id,
    email: String(d.email ?? ''),
    name: String(d.name ?? ''),
    clinic: String(d.clinic ?? ''),
    specialization: String(d.specialization ?? ''),
    access: toAccess(d.app_access),
    status: (d.status as InvitationStatus) ?? 'pending',
    invitedByEmail: String(d.invited_by_email ?? ''),
    createdAt: iso(d.created_at),
    expiresAt: iso(d.expires_at),
    acceptedAt: iso(d.accepted_at),
  };
}

/* ---------- the email ---------- */

function invitationEmail(name: string, token: string, invitedBy: string, access: PhysioAccess) {
  const link = `${appUrl()}/invite/${token}?type=physio`;
  const greeting = name ? `Hi ${name},` : 'Hi,';

  return {
    subject: 'You have been invited to Smartan Rehab',
    text: [
      greeting,
      '',
      `${invitedBy} has invited you to join Smartan Rehab as a physiotherapist (${ACCESS_LABELS[access]}).`,
      '',
      'Accept your invitation here:',
      link,
      '',
      `This link expires in ${EXPIRY_HOURS} hours and can only be used once.`,
      "If you weren't expecting this, you can ignore this email.",
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background-color: #10b981; color: white; padding: 24px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="margin: 0; font-size: 26px;">You're Invited!</h1>
        </div>
        <div style="padding: 28px; background-color: #f9fafb; border-radius: 0 0 8px 8px; border: 1px solid #e5e7eb; border-top: none;">
          <p style="font-size: 16px; color: #111;">${greeting}</p>
          <p style="font-size: 16px; color: #111;">
            <strong>${invitedBy}</strong> has invited you to join
            <strong>Smartan Rehab</strong> as a <strong>Physiotherapist</strong>
            (${ACCESS_LABELS[access]}).
          </p>
          <p style="font-size: 14px; color: #555;">
            Click the button below to set your password and get started.
          </p>
          <p style="text-align: center; margin: 32px 0;">
            <a href="${link}"
               style="display: inline-block; padding: 14px 32px; background-color: #10b981;
                      color: white; text-decoration: none; border-radius: 6px;
                      font-size: 16px; font-weight: bold;">
              Accept Invitation
            </a>
          </p>
          <p style="font-size: 13px; color: #777;">
            Or copy and paste this link into your browser:<br/>
            <span style="word-break: break-all; color: #10b981;">${link}</span>
          </p>
          <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;"/>
          <p style="font-size: 12px; color: #9ca3af; margin: 0;">
            This invitation expires in <strong>${EXPIRY_HOURS} hours</strong>.
            If you weren't expecting this email, you can safely ignore it.
          </p>
        </div>
      </div>
    `,
  };
}

/* ---------- sending ---------- */

/**
 * Invite a physiotherapist.
 *
 * Refuses when the address already has a physio record, or already has an
 * invitation outstanding - the reference service answers both with a 409, and
 * re-sending is what `resendInvitation` is for.
 */
export async function createInvitation(
  draft: InvitationDraft,
  invitedByUid: string,
  invitedByEmail: string
): Promise<PhysioInvitation> {
  const name = draft.name.trim();
  const email = draft.email.trim().toLowerCase();

  if (!name) throw new InvitationError('Enter the physiotherapist’s name.');
  if (!EMAIL_PATTERN.test(email)) throw new InvitationError('Enter a valid work email address.');

  // Already a physiotherapist here? Look them up by their Auth account, since
  // /physios is keyed by uid rather than by address.
  try {
    const existing = await adminAuth.getUserByEmail(email);
    const physio = await adminDb.collection('physios').doc(existing.uid).get();
    if (physio.exists) {
      throw new InvitationError(`${email} is already a physiotherapist here.`);
    }
  } catch (error) {
    if (error instanceof InvitationError) throw error;
    // auth/user-not-found simply means a brand new invitee.
  }

  const outstanding = await adminDb
    .collection(PHYSIO_INVITATIONS)
    .where('email', '==', email)
    .where('status', '==', 'pending')
    .limit(1)
    .get();

  if (!outstanding.empty) {
    const invite = toInvitation(outstanding.docs[0].id, outstanding.docs[0].data());
    // An expired-but-still-pending row should not block a fresh invitation.
    if (invite.expiresAt && new Date(invite.expiresAt) > new Date()) {
      throw new InvitationError(
        `${email} already has an invitation waiting. Resend or revoke it instead.`
      );
    }
    await outstanding.docs[0].ref.update({ status: 'expired' });
  }

  const token = generateToken();
  const ref = adminDb.collection(PHYSIO_INVITATIONS).doc();

  await ref.set({
    email,
    name,
    clinic: draft.clinic?.trim() ?? '',
    specialization: draft.specialization?.trim() ?? '',
    app_access: toAccess(draft.access),
    token,
    status: 'pending',
    invited_by: invitedByUid,
    invited_by_email: invitedByEmail,
    created_at: Timestamp.now(),
    expires_at: Timestamp.fromDate(expiryFromNow()),
  });

  // Sent after the record exists, so a delivery failure leaves an invitation
  // that can be resent rather than a link pointing at nothing.
  try {
    await sendEmail({ to: email, ...invitationEmail(name, token, invitedByEmail, toAccess(draft.access)) });
  } catch (error) {
    await ref.delete().catch(() => {});
    throw new InvitationError(
      `Could not send the invitation email, so nothing was saved. ${(error as Error).message}`
    );
  }

  const saved = await ref.get();
  return toInvitation(ref.id, saved.data() ?? {});
}

/** Issue a fresh token and expiry for an outstanding invitation. */
export async function resendInvitation(id: string): Promise<PhysioInvitation> {
  const ref = adminDb.collection(PHYSIO_INVITATIONS).doc(id);
  const doc = await ref.get();
  if (!doc.exists) throw new InvitationError('That invitation no longer exists.');

  const data = doc.data() ?? {};
  if (data.status !== 'pending') {
    throw new InvitationError(`That invitation is ${data.status}, so it cannot be resent.`);
  }

  // A new token invalidates the old link, which is the point: a forwarded or
  // leaked link stops working the moment the invitation is resent.
  const token = generateToken();
  await ref.update({
    token,
    expires_at: Timestamp.fromDate(expiryFromNow()),
    resent_at: Timestamp.now(),
  });

  await sendEmail({
    to: String(data.email),
    ...invitationEmail(String(data.name ?? ''), token, String(data.invited_by_email ?? ''), toAccess(data.app_access)),
  });

  const saved = await ref.get();
  return toInvitation(id, saved.data() ?? {});
}

/**
 * Edit an invitation that has not been accepted yet: who it names and which
 * app(s) it gives. The email is fixed - it is where the link went; revoke and
 * invite again to change it. The link stays the same.
 */
export async function updateInvitation(id: string, draft: InvitationDraft): Promise<PhysioInvitation> {
  const ref = adminDb.collection(PHYSIO_INVITATIONS).doc(id);
  const doc = await ref.get();
  if (!doc.exists) throw new InvitationError('That invitation no longer exists.');
  if (doc.data()?.status !== 'pending') {
    throw new InvitationError(
      `That invitation is ${doc.data()?.status}. Edit an accepted physiotherapist from the roster instead.`
    );
  }
  const name = draft.name.trim();
  if (!name) throw new InvitationError('Enter the physiotherapist’s name.');

  await ref.update({
    name,
    clinic: draft.clinic?.trim() ?? '',
    specialization: draft.specialization?.trim() ?? '',
    app_access: toAccess(draft.access),
    updated_at: Timestamp.now(),
  });
  const saved = await ref.get();
  return toInvitation(id, saved.data() ?? {});
}

/** Withdraw an invitation. A status change, not a delete. */
export async function revokeInvitation(id: string): Promise<void> {
  const ref = adminDb.collection(PHYSIO_INVITATIONS).doc(id);
  const doc = await ref.get();
  if (!doc.exists) throw new InvitationError('That invitation no longer exists.');

  if (doc.data()?.status !== 'pending') {
    throw new InvitationError(`That invitation is ${doc.data()?.status} and cannot be revoked.`);
  }

  await ref.update({ status: 'revoked', revoked_at: Timestamp.now() });
}

/** Every invitation, newest first. */
export async function listInvitations(): Promise<PhysioInvitation[]> {
  const snap = await adminDb.collection(PHYSIO_INVITATIONS).get();
  return snap.docs
    .map((d) => toInvitation(d.id, d.data()))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

/* ---------- accepting ---------- */

export interface VerifiedInvitation {
  email: string;
  name: string;
  /**
   * True when this address already signs in with a password of its own, so
   * the page asks for none and they keep it. An account with no password - a
   * user copied between projects without their hashes, or one that only ever
   * signed in another way - is false: they set one here.
   */
  existingAccount: boolean;
}

/** Whether an account can already sign in with an email and password. */
const hasPassword = (user: { providerData: { providerId: string }[] }) =>
  user.providerData.some((p) => p.providerId === 'password');

/**
 * Check a token from the accept page.
 *
 * A token that is past its expiry flips the record to `expired` on the way
 * out, so the pending list stays honest without a scheduled job.
 */
export async function verifyInvitation(token: string): Promise<VerifiedInvitation> {
  const snap = await adminDb
    .collection(PHYSIO_INVITATIONS)
    .where('token', '==', token)
    .where('status', '==', 'pending')
    .limit(1)
    .get();

  if (snap.empty) throw new InvitationError('This invitation link is not valid.');

  const doc = snap.docs[0];
  const data = doc.data();
  const expiresAt = data.expires_at as Timestamp | undefined;

  if (expiresAt && expiresAt.toDate() < new Date()) {
    await doc.ref.update({ status: 'expired' });
    throw new InvitationError('This invitation has expired. Ask for a new one.');
  }

  const email = String(data.email ?? '');
  let existingAccount = false;
  try {
    existingAccount = hasPassword(await adminAuth.getUserByEmail(email));
  } catch {
    // auth/user-not-found: they will choose a password on the accept page.
  }

  return { email, name: String(data.name ?? ''), existingAccount };
}

/**
 * Accept an invitation: create the account if needed, grant the physio role,
 * and close the invitation.
 *
 * The password is used when the account does not yet exist, or exists with
 * no password to sign in with. An invitee who already has a password keeps
 * it - this must not become a way to reset someone else's credentials from an
 * emailed link. Giving a password to an account that has none is no more
 * than a reset email allows: the link went to that same address.
 */
export async function acceptInvitation(
  token: string,
  displayName: string,
  password: string
): Promise<{ email: string; uid: string }> {
  const snap = await adminDb
    .collection(PHYSIO_INVITATIONS)
    .where('token', '==', token)
    .where('status', '==', 'pending')
    .limit(1)
    .get();

  if (snap.empty) throw new InvitationError('This invitation link is not valid.');

  const doc = snap.docs[0];
  const data = doc.data();
  const expiresAt = data.expires_at as Timestamp | undefined;

  if (expiresAt && expiresAt.toDate() < new Date()) {
    await doc.ref.update({ status: 'expired' });
    throw new InvitationError('This invitation has expired. Ask for a new one.');
  }

  const email = String(data.email ?? '');
  const name = displayName.trim() || String(data.name ?? '') || email.split('@')[0];

  let existing: Awaited<ReturnType<typeof adminAuth.getUserByEmail>> | null = null;
  try {
    existing = await adminAuth.getUserByEmail(email);
  } catch {
    // auth/user-not-found: a brand new invitee, created below.
  }

  let uid: string;
  if (existing) {
    uid = existing.uid;
    if (!hasPassword(existing)) {
      if (password.length < 8) {
        throw new InvitationError('Choose a password of at least 8 characters.');
      }
      await adminAuth.updateUser(uid, { password, emailVerified: true });
    }
  } else {
    if (password.length < 8) {
      throw new InvitationError('Choose a password of at least 8 characters.');
    }
    const created = await adminAuth.createUser({
      email,
      password,
      displayName: name,
      emailVerified: true, // opening the emailed link proves the address
    });
    uid = created.uid;
  }

  // The role IS this record; creating it is what makes them a physiotherapist.
  // Field names match what invite.ts writes and the roster reads - a physio
  // created this way must be indistinguishable from any other.
  await adminDb.collection('physios').doc(uid).set(
    {
      physioID: uid,
      physio_name: name,
      physio_email: email,
      physio_clinic: String(data.clinic ?? ''),
      physio_specialization: String(data.specialization ?? ''),
      physio_caseload: null,
      app_access: toAccess(data.app_access),
      invitation_id: doc.id,
      created_at: Timestamp.now(),
    },
    { merge: true }
  );

  await doc.ref.update({
    status: 'accepted',
    accepted_at: Timestamp.now(),
    accepted_by: uid,
    token: '', // spent, so the link cannot be replayed
  });

  // Their practice code (SMA-REHAB-001), so it is on the record - and ready to
  // hand to patients - from the first sign-in. Idempotent: an account that
  // already has one keeps it. A failure here must not undo a finished sign-up;
  // sign-in and the Join requests page both issue it again.
  // ...and whichever code(s) the admin's choice of app needs: the practice
  // code for the full dashboard, the Reminder code for Reminder.
  const access = toAccess(data.app_access);
  if (canUseFull(access)) {
    await getOrIssuePhysioCode(uid).catch((error) => {
      console.error('[physio-invitations] could not issue a join code for', uid, error);
    });
  }
  if (canUseReminder(access)) {
    await getOrIssueReminderCode(uid).catch((error) => {
      console.error('[physio-invitations] could not issue a Reminder code for', uid, error);
    });
  }

  return { email, uid };
}
