/**
 * Accepting a physiotherapist invitation.
 *
 * Lives in the (auth) route group so it wears the same branded shell as
 * sign-in - a route group does not change the URL, so this is still
 * /invite/[token], which is what the emailed link points at.
 *
 * Public by design: the invitee has no account yet, so there is nothing to
 * sign in with. The token in the URL is the authorisation - 256 bits, single
 * use, valid for 24 hours - and it is checked on the server before this page
 * renders anything, so an invalid link never reaches the form.
 */

import Link from 'next/link';
import { AcceptInvitation } from './accept';
import {
  acceptInvitationAction,
  verifyInvitationAction,
} from '@/app/dashboard/admin/physiotherapists/invitation-actions';

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await verifyInvitationAction(token);

  if (!result.ok) {
    return (
      <div style={{ maxWidth: '26rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0e1f1a', marginBottom: '0.5rem' }}>
          This link cannot be used
        </h1>
        <p style={{ color: '#5b7a72', fontSize: '0.95rem', marginBottom: '1.5rem' }}>
          {result.message}
        </p>
        <Link
          href="/sign-in/physio"
          style={{ color: '#1f9d5a', fontWeight: 600, fontSize: '0.95rem' }}
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <AcceptInvitation
      token={token}
      email={result.email ?? ''}
      name={result.name ?? ''}
      existingAccount={Boolean(result.existingAccount)}
      accept={acceptInvitationAction}
    />
  );
}
