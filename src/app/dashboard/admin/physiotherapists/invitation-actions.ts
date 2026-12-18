'use server';

/**
 * Server actions for physiotherapist invitations.
 *
 * Inviting is a doctor permission, re-checked here rather than trusted from
 * the page: a server action is reachable on its own.
 *
 * Accepting is deliberately NOT gated - the invitee is, by definition, not
 * signed in yet. Its authorisation is the token itself, which is 256 bits of
 * entropy, single-use, and expires in 24 hours.
 */

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/data/scope';
import {
  acceptInvitation,
  createInvitation,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  updateInvitation,
  verifyInvitation,
  InvitationError,
  type InvitationDraft,
  type PhysioInvitation,
} from '@/lib/physios/invitations';
import { EmailError } from '@/lib/email/resend';

export interface InvitationState {
  ok: boolean;
  message: string;
  invitations?: PhysioInvitation[];
}

const PATH = '/dashboard/admin/physiotherapists';

function toState(error: unknown, fallback: string): InvitationState {
  // Both carry text written for the person reading the screen.
  if (error instanceof InvitationError || error instanceof EmailError) {
    return { ok: false, message: error.message };
  }
  console.error(`[physio-invitations] ${fallback}`, error);
  return { ok: false, message: fallback };
}

export async function sendInvitationAction(draft: InvitationDraft): Promise<InvitationState> {
  const doctor = await requireRole('doctor');

  try {
    const invitation = await createInvitation(draft, doctor.uid, doctor.email);
    revalidatePath(PATH);
    return { ok: true, message: `Invitation sent to ${invitation.email}. It expires in 24 hours.` };
  } catch (error) {
    return toState(error, 'Could not send that invitation. Please try again.');
  }
}

export async function resendInvitationAction(id: string): Promise<InvitationState> {
  await requireRole('doctor');

  try {
    const invitation = await resendInvitation(id);
    revalidatePath(PATH);
    return { ok: true, message: `New invitation sent to ${invitation.email}. The old link no longer works.` };
  } catch (error) {
    return toState(error, 'Could not resend that invitation. Please try again.');
  }
}

export async function updateInvitationAction(id: string, draft: InvitationDraft): Promise<InvitationState> {
  await requireRole('doctor');

  try {
    const invitation = await updateInvitation(id, draft);
    revalidatePath(PATH);
    return { ok: true, message: `Invitation for ${invitation.email} updated.` };
  } catch (error) {
    return toState(error, 'Could not update that invitation. Please try again.');
  }
}

export async function revokeInvitationAction(id: string): Promise<InvitationState> {
  await requireRole('doctor');

  try {
    await revokeInvitation(id);
    revalidatePath(PATH);
    return { ok: true, message: 'Invitation revoked. The link no longer works.' };
  } catch (error) {
    return toState(error, 'Could not revoke that invitation. Please try again.');
  }
}

export async function listInvitationsAction(): Promise<InvitationState> {
  await requireRole('doctor');

  try {
    return { ok: true, message: '', invitations: await listInvitations() };
  } catch (error) {
    return toState(error, 'Could not load invitations.');
  }
}

/* ---------- reachable without a session ---------- */

export interface AcceptState {
  ok: boolean;
  message: string;
  email?: string;
  /** Decides where the accept page sends them next. */
  role?: 'doctor' | 'physio';
}

/**
 * Called by the accept page to decide which form to show.
 *
 * One link shape serves both kinds of invitation. A doctor invitation is
 * checked first because version 2 issues them; the version 1 physiotherapist
 * invitation is the fallback. Neither token can be mistaken for the other -
 * they are 256-bit random values in separate collections.
 */
export async function verifyInvitationAction(token: string): Promise<{
  ok: boolean;
  message: string;
  kind?: 'physio';
  email?: string;
  name?: string;
  practiceName?: string;
  patientCount?: number;
  existingAccount?: boolean;
}> {
  try {
    const invitation = await verifyInvitation(token);
    return { ok: true, message: '', kind: 'physio', ...invitation };
  } catch (error) {
    if (error instanceof InvitationError) return { ok: false, message: error.message };
    console.error('[physio-invitations] verify failed', error);
    return { ok: false, message: 'Could not check that invitation link.' };
  }
}

export async function acceptInvitationAction(
  token: string,
  name: string,
  password: string
): Promise<AcceptState> {
  try {
    const { email } = await acceptInvitation(token, name, password);
    return { ok: true, message: 'Your account is ready. Sign in to continue.', email, role: 'physio' };
  } catch (error) {
    if (error instanceof InvitationError) return { ok: false, message: error.message };
    console.error('[physio-invitations] accept failed', error);
    return { ok: false, message: 'Could not complete your sign-up. Please try again.' };
  }
}
