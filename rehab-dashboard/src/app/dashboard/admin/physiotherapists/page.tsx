import { PhysiosView } from '@/components/dashboard/views/people';
import PendingInvitations from '@/components/dashboard/PendingInvitations';
import { getPhysios } from '@/lib/data/dashboard';
import { requireRoleAnd } from '@/lib/data/scope';
import { listInvitations } from '@/lib/physios/invitations';
import {
  invitePhysioAction,
  removePhysioAction,
  resendPhysioInviteAction,
  updatePhysioAction,
} from './actions';
import { resendInvitationAction, revokeInvitationAction, updateInvitationAction } from './invitation-actions';

export default async function Page() {
  const [, [physios, invitations]] = await requireRoleAnd('doctor', () =>
    Promise.all([getPhysios(), listInvitations()])
  );

  return (
    <>
      <PhysiosView
        role="doctor"
        physios={physios}
        manage={{
          invite: invitePhysioAction,
          update: updatePhysioAction,
          remove: removePhysioAction,
          resend: resendPhysioInviteAction,
        }}
      />
      <PendingInvitations
        invitations={invitations}
        resend={resendInvitationAction}
        revoke={revokeInvitationAction}
        update={updateInvitationAction}
      />
    </>
  );
}
