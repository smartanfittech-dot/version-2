'use client';

/**
 * Every physiotherapist invitation the admin has sent, filterable by status.
 *
 * A pending invitation can be edited (name, clinic, specialization and which
 * app it gives - Full access, Reminder or both), resent - which mints a new
 * token and kills the old link - or revoked, which is a status change rather
 * than a delete so the record of who was invited survives. Accepted ones are
 * edited from the roster above, where the physiotherapist now lives.
 */

import React, { useMemo, useState, useTransition } from 'react';
import { Edit2, Mail, RefreshCw, Trash2 } from '@/components/icons';
import { Panel } from './widgets';
import { INK, MUTED } from './ui';
import InvitePhysioModal, { type PhysioFormValues } from './InvitePhysioModal';
import type { PhysioDraft } from '@/lib/physios/invite';
import type { PhysioInvitation, InvitationDraft } from '@/lib/physios/invitations';
import type { InvitationState } from '@/app/dashboard/admin/physiotherapists/invitation-actions';
import { ACCESS_LABELS } from '@/shared/physioAccess';

/** "in 21 hours", or "expired" once the moment has passed. */
function expiry(iso: string | null): { label: string; expired: boolean } {
  if (!iso) return { label: 'no expiry recorded', expired: false };

  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return { label: 'expired', expired: true };

  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 1) return { label: `expires in ${hours}h`, expired: false };
  return { label: `expires in ${Math.max(1, Math.round(ms / 60_000))}m`, expired: false };
}

type Shown = 'pending' | 'accepted' | 'expired' | 'revoked';

/** A pending invitation past its expiry reads as expired, as it is. */
function shownStatus(i: PhysioInvitation): Shown {
  if (i.status === 'pending' && expiry(i.expiresAt).expired) return 'expired';
  return i.status;
}

const TABS: ('all' | Shown)[] = ['all', 'pending', 'accepted', 'expired', 'revoked'];
const TAB_LABEL: Record<(typeof TABS)[number], string> = {
  all: 'All',
  pending: 'Pending',
  accepted: 'Accepted',
  expired: 'Expired',
  revoked: 'Revoked',
};
const STATUS_TONE: Record<Shown, string> = {
  pending: 'bg-sr-amber-soft text-sr-amber',
  accepted: 'bg-sr-green-soft text-sr-green',
  expired: 'bg-sr-grey-soft text-sr-muted',
  revoked: 'bg-sr-red-soft text-sr-red',
};
const ACCESS_TONE = {
  full: 'bg-sr-green-soft text-sr-green',
  reminder: 'bg-sr-purple-soft text-sr-purple',
  both: 'bg-sr-blue-soft text-sr-blue',
} as const;

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : '');

export default function PendingInvitations({
  invitations,
  resend,
  revoke,
  update,
}: {
  invitations: PhysioInvitation[];
  resend: (id: string) => Promise<InvitationState>;
  revoke: (id: string) => Promise<InvitationState>;
  update: (id: string, draft: InvitationDraft) => Promise<InvitationState>;
}) {
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>('all');
  const [editing, setEditing] = useState<PhysioFormValues | null>(null);
  const [, startTransition] = useTransition();

  const counts = useMemo(() => {
    const c = new Map<string, number>([['all', invitations.length]]);
    for (const i of invitations) c.set(shownStatus(i), (c.get(shownStatus(i)) ?? 0) + 1);
    return c;
  }, [invitations]);
  const shown = tab === 'all' ? invitations : invitations.filter((i) => shownStatus(i) === tab);

  const run = (id: string, action: () => Promise<InvitationState>) => {
    setBusy(id);
    setStatus(null);
    startTransition(async () => {
      try {
        setStatus(await action());
      } catch {
        setStatus({ ok: false, message: 'That did not work. Please try again.' });
      } finally {
        setBusy(null);
      }
    });
  };

  if (!invitations.length) return null;

  return (
    <div style={{ marginTop: '1.5rem' }}>
      <Panel title={`Invitations (${invitations.length})`} icon={Mail}>
        <div className="flex flex-wrap gap-1 px-5 pt-4">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                tab === t ? 'bg-sr-dark text-white' : 'text-sr-ink hover:bg-sr-shelf'
              }`}
            >
              {TAB_LABEL[t]} <span className={tab === t ? 'text-white' : 'text-sr-body'}>{counts.get(t) ?? 0}</span>
            </button>
          ))}
        </div>

        {status && (
          <p
            className="text-sm mx-5 mt-4 rounded-lg px-3 py-2"
            style={{
              color: status.ok ? '#1f6b43' : '#b42318',
              backgroundColor: status.ok ? '#e9f8ee' : '#fef3f2',
              border: `1px solid ${status.ok ? '#bfe6cd' : '#fecdc9'}`,
            }}
          >
            {status.message}
          </p>
        )}

        {shown.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-sr-muted">No {TAB_LABEL[tab].toLowerCase()} invitations.</p>
        ) : (
          <ul style={{ padding: '1.15rem', display: 'grid', gap: '0.6rem' }}>
            {shown.map((invite) => {
              const state = shownStatus(invite);
              const { label } = expiry(invite.expiresAt);
              const open = invite.status === 'pending';
              return (
                <li
                  key={invite.id}
                  className="flex flex-wrap items-center justify-between gap-3 border border-sr-line rounded-lg px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate" style={{ color: INK }}>
                      {invite.name || invite.email}
                    </p>
                    <p className="text-xs truncate" style={{ color: MUTED }}>
                      {invite.email}
                      {invite.clinic ? ` · ${invite.clinic}` : ''}
                      {invite.invitedByEmail ? ` · invited by ${invite.invitedByEmail}` : ''}
                      {invite.createdAt ? ` · ${day(invite.createdAt)}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 flex-none">
                    <span className={`text-xs font-semibold px-2 py-1 rounded-full ${ACCESS_TONE[invite.access]}`}>
                      {ACCESS_LABELS[invite.access]}
                    </span>
                    <span className={`text-xs font-semibold px-2 py-1 rounded-full ${STATUS_TONE[state]}`}>
                      {state === 'pending'
                        ? label
                        : state === 'accepted'
                          ? `accepted${invite.acceptedAt ? ` ${day(invite.acceptedAt)}` : ''}`
                          : state}
                    </span>

                    {open && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setEditing({
                              uid: invite.id,
                              name: invite.name,
                              email: invite.email,
                              clinic: invite.clinic,
                              specialization: invite.specialization,
                              access: invite.access,
                            })
                          }
                          disabled={busy === invite.id}
                          title="Change the name, clinic or app access"
                          className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-sr-line text-sr-body hover:bg-sr-shelf disabled:opacity-50"
                        >
                          <Edit2 size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => run(invite.id, () => resend(invite.id))}
                          disabled={busy === invite.id}
                          title="Send a new link. The current one stops working."
                          className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-sr-line text-sr-body hover:bg-sr-shelf disabled:opacity-50"
                        >
                          <RefreshCw size={13} /> Resend
                        </button>
                        <button
                          type="button"
                          onClick={() => run(invite.id, () => revoke(invite.id))}
                          disabled={busy === invite.id}
                          title="Withdraw this invitation"
                          className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-sr-line text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 size={13} /> Revoke
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {editing && (
        <InvitePhysioModal
          key={editing.uid}
          open
          title="Edit invitation"
          hideCaseload
          initial={editing}
          onClose={() => setEditing(null)}
          onSubmit={async (draft: PhysioDraft) => {
            const result = await update(editing.uid as string, {
              name: draft.name,
              email: draft.email,
              clinic: draft.clinic,
              specialization: draft.specialization,
              access: draft.access,
            });
            if (result.ok) setStatus(result);
            return result;
          }}
        />
      )}
    </div>
  );
}
