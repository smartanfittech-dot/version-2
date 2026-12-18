'use server';

/**
 * Server actions for the physiotherapist roster.
 *
 * `physios.invite` is a doctor permission, and the role is re-checked here
 * rather than trusted from the page: a server action is reachable on its own.
 */

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/data/scope';
import {
  removePhysio,
  resendPhysioInvite,
  updatePhysio,
  PhysioError,
  type PhysioDraft,
} from '@/lib/physios/invite';
import { createInvitation, InvitationError } from '@/lib/physios/invitations';
import { EmailError } from '@/lib/email/resend';

export interface PhysioActionState {
  ok: boolean;
  message: string;
}

const PATH = '/dashboard/admin/physiotherapists';

function toState(error: unknown, fallback: string): PhysioActionState {
  // All three carry text written for the person reading the screen.
  if (error instanceof PhysioError || error instanceof InvitationError || error instanceof EmailError) {
    return { ok: false, message: error.message };
  }
  console.error(`[physios] ${fallback}`, error);
  return { ok: false, message: fallback };
}

/**
 * Invite a physiotherapist.
 *
 * This no longer creates an account. It records an invitation and emails a
 * single-use link; the Auth user and the /physios record are created when the
 * invitee accepts, so a mistyped address costs an expired invitation rather
 * than an orphaned account that already holds the physio role.
 */
export async function invitePhysioAction(draft: PhysioDraft): Promise<PhysioActionState> {
  const doctor = await requireRole('doctor');

  try {
    const invitation = await createInvitation(
      {
        name: draft.name,
        email: draft.email,
        clinic: draft.clinic,
        specialization: draft.specialization,
        access: draft.access,
      },
      doctor.uid,
      doctor.email
    );
    revalidatePath(PATH);
    return {
      ok: true,
      message: `Invitation sent to ${invitation.email}. The link expires in 24 hours.`,
    };
  } catch (error) {
    return toState(error, 'Could not invite that physiotherapist. Please try again.');
  }
}

export async function updatePhysioAction(
  uid: string,
  draft: PhysioDraft
): Promise<PhysioActionState> {
  await requireRole('doctor');

  try {
    await updatePhysio(uid, draft);
    revalidatePath(PATH);
    return { ok: true, message: `${draft.name.trim()} updated.` };
  } catch (error) {
    return toState(error, 'Could not save those changes. Please try again.');
  }
}

export async function removePhysioAction(uid: string): Promise<PhysioActionState> {
  await requireRole('doctor');

  try {
    await removePhysio(uid);
    revalidatePath(PATH);
    revalidatePath('/dashboard/admin/patients');
    return { ok: true, message: 'Physiotherapist removed and their patients unassigned.' };
  } catch (error) {
    return toState(error, 'Could not remove that physiotherapist. Please try again.');
  }
}

/**
 * Send a physiotherapist who has already accepted a fresh password link.
 *
 * Distinct from resending an invitation: that applies to someone who has not
 * joined yet and is keyed by invitation id, and lives in invitation-actions.
 * This one is for an existing account whose owner cannot get in.
 */
export async function resendPhysioInviteAction(uid: string): Promise<PhysioActionState> {
  await requireRole('doctor');

  try {
    const result = await resendPhysioInvite(uid);
    revalidatePath(PATH);
    return { ok: result.emailSent, message: result.message };
  } catch (error) {
    return toState(error, 'Could not send that password link. Please try again.');
  }
}
