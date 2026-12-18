/**
 * Settings view. Support tickets live in ../SupportCenter.tsx.
 */

'use client';

import React, { useRef, useState, useTransition } from 'react';
import type { Role } from '@/config/rbac';
import { Settings as SettingsIcon, Upload, Trash2 } from '@/components/icons';
import { Panel } from '../widgets';
import { Field, PageHeader, PrimaryButton, ToggleRow, INK } from '../ui';
import { saveProfileAction, uploadOrganizationLogoAction, removeOrganizationLogoAction } from '@/app/dashboard/settings-actions';
import { cropToSquare } from '@/lib/image/cropSquare';

/** The signed-in user's profile, resolved server-side. */
export interface SettingsProfile {
  name: string;
  email: string;
  licenceNumber: string;
  clinic: string;
  /** The sidebar's brand name for a physio's practice; '' for a doctor or an unset one. */
  organizationName: string;
  /** The practice's uploaded logo; '' when none is set. */
  logoUrl: string;
  /** Shown under the brand name in the sidebar, in place of the generic role label. */
  specialization: string;
}

/** "Arun Kumar" -> "AK"; falls back to "SR" for an empty/unset name. */
function initials(name: string) {
  return (
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || 'SR'
  );
}

export function SettingsView({ role, profile }: { role: Role; profile: SettingsProfile }) {
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();

  // The logo uploads (and clears) itself, separately from the rest of the
  // form - an avatar-style control shouldn't wait on "Save changes" to take
  // effect, and shouldn't be lost if the physio edits other fields first.
  const [logoUrl, setLogoUrl] = useState(profile.logoUrl);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  // The inputs are uncontrolled, so the form hands their values over as
  // FormData rather than every keystroke going through React state.
  const save = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setStatus(null);
    startTransition(async () => setStatus(await saveProfileAction(data)));
  };

  const uploadLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoError('');
    setLogoBusy(true);
    try {
      const squared = await cropToSquare(file);
      const form = new FormData();
      form.append('file', squared);
      const result = await uploadOrganizationLogoAction(form);
      if (result.ok && result.url) setLogoUrl(result.url);
      else setLogoError(result.message);
    } catch {
      setLogoError('Could not upload that logo. Please try again.');
    } finally {
      setLogoBusy(false);
    }
  };

  const removeLogo = () => {
    setLogoError('');
    setLogoBusy(true);
    removeOrganizationLogoAction()
      .then((result) => {
        if (result.ok) setLogoUrl('');
        else setLogoError(result.message);
      })
      .catch(() => setLogoError('Could not remove the logo. Please try again.'))
      .finally(() => setLogoBusy(false));
  };

  return (
    <form onSubmit={save}>
      <PageHeader
        title="Settings"
        description="Your profile and notification preferences."
        action={
          <PrimaryButton type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save changes'}
          </PrimaryButton>
        }
      />

      {status && (
        <p
          className="text-sm rounded-lg px-3 py-2"
          style={{
            marginBottom: '1rem',
            color: status.ok ? '#1f6b43' : '#b42318',
            backgroundColor: status.ok ? '#e9f8ee' : '#fef3f2',
            border: `1px solid ${status.ok ? '#bfe6cd' : '#fecdc9'}`,
          }}
        >
          {status.message}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2" style={{ gap: '1.5rem' }}>
        <Panel title="Profile" icon={SettingsIcon}>
          <div style={{ padding: '1.15rem' }}>
            <Field label="Full name" name="name" defaultValue={profile.name} />
            <Field
              label="Email"
              type="email"
              defaultValue={profile.email}
              readOnly
              hint="This is the address you sign in with, so it cannot be changed here."
            />
            <Field
              label={role === 'doctor' ? 'Medical registration number' : 'Physiotherapy licence number'}
              name="reference"
              defaultValue={profile.licenceNumber}
              hint="Shown on referrals and outcome reports."
            />
            <Field
              label={role === 'doctor' ? 'Primary hospital' : 'Clinic'}
              name="place"
              defaultValue={profile.clinic}
            />
          </div>
        </Panel>

        <div className="flex flex-col" style={{ gap: '1.5rem' }}>
          {role === 'physio' && (
            <Panel title="Organization" icon={SettingsIcon}>
              <div style={{ padding: '1.15rem' }}>
                <span
                  className="block font-semibold"
                  style={{ fontSize: '0.85rem', color: INK, marginBottom: '0.4rem' }}
                >
                  Logo
                </span>
                <div className="flex items-center gap-3">
                  {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={logoUrl}
                      alt=""
                      className="h-14 w-14 flex-shrink-0 rounded-lg object-cover border border-sr-line"
                    />
                  ) : (
                    <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-lg bg-sr-primary text-base font-bold text-white">
                      {initials(profile.organizationName)}
                    </span>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={logoBusy}
                        onClick={() => fileInput.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sr-control px-3 py-1.5 text-xs font-semibold text-sr-body hover:bg-sr-shelf disabled:opacity-40"
                      >
                        <Upload size={13} /> {logoBusy ? 'Working…' : logoUrl ? 'Replace logo' : 'Upload logo'}
                      </button>
                      {logoUrl && (
                        <button
                          type="button"
                          disabled={logoBusy}
                          onClick={removeLogo}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40"
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      )}
                    </div>
                    <span className="text-xs text-sr-muted">
                      JPG, PNG, WebP, GIF, SVG, BMP, TIFF or AVIF, up to 5 MB. Automatically
                      center-cropped to a square - no particular ratio needed.
                    </span>
                  </div>
                </div>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml,image/bmp,image/tiff,image/avif"
                  className="hidden"
                  disabled={logoBusy}
                  onChange={(e) => {
                    uploadLogo(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                {logoError && <p className="mt-2 text-xs text-red-600">{logoError}</p>}

                <div style={{ marginTop: '1.15rem' }}>
                  <Field
                    label="Organization name"
                    name="organizationName"
                    defaultValue={profile.organizationName}
                    hint="Shown in place of “Smartan Rehab” at the top of your sidebar, with the logo above."
                  />
                </div>
                <Field
                  label="Specialization"
                  name="specialization"
                  defaultValue={profile.specialization}
                  hint="Shown under your organization name in the sidebar, in place of “Physiotherapist”."
                />
              </div>
            </Panel>
          )}

          <Panel title="Notifications" icon={SettingsIcon}>
            <div style={{ padding: '0.25rem 1.15rem 1.15rem' }}>
              <ToggleRow
                label="Adherence alerts"
                description="Email me when a patient drops below 70% adherence."
                defaultChecked
              />
              <ToggleRow
                label={role === 'doctor' ? 'Referral updates' : 'New referrals'}
                description={
                  role === 'doctor'
                    ? 'Notify me when a physiotherapist accepts or declines a referral.'
                    : 'Notify me when a referral is routed to me.'
                }
                defaultChecked
              />
              <ToggleRow
                label="Weekly summary"
                description="A Monday digest of sessions, adherence and outcomes."
              />
            </div>
          </Panel>

        </div>
      </div>
    </form>
  );
}
