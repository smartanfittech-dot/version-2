/**
 * Invite / edit a physiotherapist
 *
 * Inviting sends a single-use link that expires in 24 hours; the account and
 * the /physios record are created when the invitee accepts, not here. There is
 * therefore no password to set at this point - the invitee chooses their own.
 *
 * The same form edits an existing physiotherapist; their email is fixed then,
 * because it is the address they sign in with.
 */

'use client';

import React, { useState, useTransition } from 'react';
import { Send, X } from '@/components/icons';
import type { PhysioDraft } from '@/lib/physios/invite';
import type { PhysioActionState } from '@/app/dashboard/admin/physiotherapists/actions';
import { ACCESS_HINTS, ACCESS_LABELS, DEFAULT_ACCESS, SELECTABLE_PHYSIO_ACCESS, type PhysioAccess } from '@/shared/physioAccess';

export interface PhysioFormValues {
  /** Present when editing; absent when inviting. */
  uid?: string;
  name: string;
  email: string;
  clinic?: string;
  specialization?: string;
  caseload?: number | null;
  access?: PhysioAccess;
}

export default function InvitePhysioModal({
  open,
  onClose,
  onSubmit,
  initial,
  title,
  hideCaseload = false,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (draft: PhysioDraft) => Promise<PhysioActionState>;
  initial?: PhysioFormValues;
  /** Overrides the heading, e.g. when editing an invitation rather than a physio. */
  title?: string;
  /** An invitation has no caseload yet. */
  hideCaseload?: boolean;
}) {
  const editing = Boolean(initial?.uid);
  const [access, setAccess] = useState<PhysioAccess>(initial?.access ?? DEFAULT_ACCESS);

  const [name, setName] = useState(initial?.name ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [clinic, setClinic] = useState(initial?.clinic ?? '');
  const [specialization, setSpecialization] = useState(initial?.specialization ?? '');
  const [caseload, setCaseload] = useState(
    initial?.caseload == null ? '' : String(initial.caseload)
  );
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  if (!open) return null;

  const close = () => {
    setError('');
    onClose();
  };

  const submit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) return setError('Enter the physiotherapist’s name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return setError('Enter a valid email address.');
    }
    if (caseload.trim() && !/^\d{1,4}$/.test(caseload.trim())) {
      return setError('Caseload must be a whole number, or left blank.');
    }

    startTransition(async () => {
      const result = await onSubmit({
        name: name.trim(),
        email: email.trim(),
        clinic: clinic.trim(),
        specialization: specialization.trim(),
        caseload: caseload.trim() ? Number(caseload.trim()) : null,
        access,
      });

      if (result.ok) close();
      else setError(result.message);
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-sr-line">
          <h2 className="text-lg font-semibold text-sr-ink">
            {title ?? (editing ? 'Edit Physiotherapist' : 'Invite Physiotherapist')}
          </h2>
          <button onClick={close} aria-label="Close" className="p-1 hover:bg-sr-shelf rounded text-sr-muted">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="px-6 py-5 space-y-4">
          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
          )}

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Full name *</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Physiotherapist name"
              autoFocus
              className="w-full px-3 py-2 border border-sr-line rounded-lg text-sr-ink focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Work email *</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@clinic.com"
              disabled={editing}
              className="w-full px-3 py-2 border border-sr-line rounded-lg text-sr-ink focus:outline-none focus:ring-2 focus:ring-sr-primary/30 disabled:bg-gray-50 disabled:text-gray-500"
            />
            <p className="text-xs text-gray-400 mt-1">
              {editing
                ? 'This is the address they sign in with, so it cannot be changed here.'
                : 'They’ll be emailed a link to join. It expires in 24 hours.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-sr-body mb-1">Clinic</label>
              <input
                value={clinic}
                onChange={(e) => setClinic(e.target.value)}
                placeholder="e.g. Smartan Ortho"
                className="w-full px-3 py-2 border border-sr-line rounded-lg text-sr-ink focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-sr-body mb-1">Specialization</label>
              <input
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                placeholder="e.g. Sports injury"
                className="w-full px-3 py-2 border border-sr-line rounded-lg text-sr-ink focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
              />
            </div>
          </div>

          <fieldset>
            <legend className="block text-sm font-medium text-sr-body mb-1">App access *</legend>
            <div className="grid gap-2">
              {SELECTABLE_PHYSIO_ACCESS.map((a) => (
                <label
                  key={a}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 ${
                    access === a ? 'border-sr-primary bg-sr-primary-soft' : 'border-sr-line hover:bg-sr-shelf'
                  }`}
                >
                  <input
                    type="radio"
                    name="app-access"
                    value={a}
                    checked={access === a}
                    onChange={() => setAccess(a)}
                    className="mt-0.5 accent-[#10806C]"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-sr-ink">{ACCESS_LABELS[a]}</span>
                    <span className="block text-xs text-sr-muted">{ACCESS_HINTS[a]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {!hideCaseload && (
          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Caseload</label>
            <input
              value={caseload}
              onChange={(e) => setCaseload(e.target.value)}
              placeholder="Leave blank to count assigned patients"
              inputMode="numeric"
              className="w-full px-3 py-2 border border-sr-line rounded-lg text-sr-ink focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
            />
            <p className="text-xs text-gray-400 mt-1">
              A number entered here is shown as-is and will not update itself. Left blank, the
              roster shows how many patients are actually assigned.
            </p>
          </div>
          )}


          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={close}
              className="flex-1 px-4 py-2 border border-sr-line rounded-lg text-sr-body hover:bg-sr-shelf"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending}
              className="flex-1 px-4 py-2 bg-sr-primary text-white rounded-lg hover:bg-sr-primary-hover disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              {!editing && <Send size={16} />}
              {pending ? 'Saving…' : editing ? 'Save changes' : 'Send invite'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
