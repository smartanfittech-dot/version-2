/**
 * Add patient — a physiotherapist adding someone to their own caseload.
 *
 * Three steps: the patient's phone number, the one-time code Firebase texts to
 * it, then their profile. Phone sign-in runs on a SECOND Firebase app instance
 * with in-memory persistence, so verifying the patient never touches the
 * physio's own session; its ID token is all the server needs (see
 * `src/lib/patients/physioAddPatient.ts`).
 */

'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { usePhoneOtp, authMessage } from '@/lib/auth/phoneOtp';
import { ArrowLeft, CheckCircle2, Phone } from '@/components/icons';
import { PageHeader, PrimaryButton, SecondaryButton } from '../ui';
import type { AddPatientResult } from '@/app/dashboard/physio/patients/new/actions';
import type { Gender, NewPatientDetails, VerifiedPatient } from '@/lib/patients/physioAddPatient';

const RECAPTCHA_ID = 'add-patient-recaptcha';
const RESEND_SECONDS = 30;

const FIELD =
  'w-full rounded-lg border border-sr-control bg-white px-3 py-2.5 text-sm text-sr-ink outline-none placeholder:text-sr-muted focus:border-sr-primary focus:ring-2 focus:ring-sr-primary/20 disabled:bg-sr-shelf disabled:text-sr-muted';
const LABEL = 'mb-1.5 block text-[13px] font-semibold text-sr-ink';

const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
];

type Step = 'phone' | 'otp' | 'details';

interface Form {
  name: string;
  dateOfBirth: string;
  email: string;
  gender: Gender | '';
  heightCm: string;
  weightKg: string;
}

const EMPTY_FORM: Form = { name: '', dateOfBirth: '', email: '', gender: '', heightCm: '', weightKg: '' };

export function AddPatientView({
  defaultCountryCode,
  lookup,
  add,
  backHref = '/dashboard/physio/patients',
  backLabel = 'Back to patients',
  patientBase = '/dashboard/physio/patients/',
  listName = 'your caseload',
}: {
  defaultCountryCode: string;
  lookup: (idToken: string) => Promise<AddPatientResult<VerifiedPatient>>;
  add: (idToken: string, details: NewPatientDetails) => Promise<AddPatientResult<{ uid: string }>>;
  /** Where Back and Cancel go. */
  backHref?: string;
  backLabel?: string;
  /** Where a saved patient opens: this, then their uid. Plain text, so a server page can pass it. */
  patientBase?: string;
  /** Where the patient goes, for the header and the "already added" note. */
  listName?: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('phone');
  const [number, setNumber] = useState('');
  const [code, setCode] = useState('');
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [verified, setVerified] = useState<VerifiedPatient | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resendIn, setResendIn] = useState(0);

  const otp = usePhoneOtp(RECAPTCHA_ID);
  const idToken = useRef('');

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  /** E.164: as typed when it starts with +, otherwise the default country code in front (a leading 0 dropped). */
  const digits = number.replace(/[\s()-]/g, '');
  const dial = defaultCountryCode.startsWith('+') ? defaultCountryCode : `+${defaultCountryCode}`;
  const phone = digits.startsWith('+') ? digits : `${dial}${digits.replace(/^0+/, '')}`;

  const sendCode = async () => {
    setError('');
    if (!/^\+\d{8,15}$/.test(phone)) {
      setError('Enter the patient\'s mobile number.');
      return;
    }
    setBusy(true);
    try {
      await otp.send(phone);
      setCode('');
      setStep('otp');
      setResendIn(RESEND_SECONDS);
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    setError('');
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code.');
      return;
    }
    setBusy(true);
    try {
      idToken.current = await otp.confirm(code);

      const result = await lookup(idToken.current);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      const found = result.data;
      setVerified(found);
      const e = found.existing;
      setForm({
        name: e?.name ?? '',
        dateOfBirth: e?.dateOfBirth ?? '',
        email: e?.email ?? '',
        gender: e?.gender ?? '',
        heightCm: e?.heightCm != null ? String(e.heightCm) : '',
        weightKg: e?.weightKg != null ? String(e.weightKg) : '',
      });
      setStep('details');
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError('');
    if (!form.gender) {
      setError('Choose a gender.');
      return;
    }
    setBusy(true);
    try {
      const result = await add(idToken.current, {
        name: form.name,
        dateOfBirth: form.dateOfBirth,
        email: form.email,
        gender: form.gender,
        heightCm: Number(form.heightCm),
        weightKg: Number(form.weightKg),
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.push(`${patientBase}${encodeURIComponent(result.data.uid)}`);
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader
        title="Add patient"
        description={`Verify the patient's mobile number, then fill in their details. They are added to ${listName}.`}
        action={
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sr-control bg-white px-3.5 py-2 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf"
          >
            <ArrowLeft size={15} /> {backLabel}
          </Link>
        }
      />

      <section className="mx-auto max-w-xl rounded-xl border border-sr-line bg-white p-6">
        <Steps step={step} />

        {step === 'phone' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendCode();
            }}
          >
            <label className={LABEL} htmlFor="patient-phone">
              Mobile number
            </label>
            <input
              id="patient-phone"
              type="tel"
              autoFocus
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              placeholder={`${dial} 98765 43210`}
              inputMode="tel"
              autoComplete="off"
              className={FIELD}
            />
            <p className="mt-2 text-xs text-sr-muted">
              We&apos;ll text a 6-digit code to this number. {dial} is added if you leave out the country code.
            </p>
            <div className="mt-5">
              <PrimaryButton type="submit" disabled={busy}>
                <Phone size={15} /> {busy ? 'Sending…' : 'Send code'}
              </PrimaryButton>
            </div>
          </form>
        )}

        {step === 'otp' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verifyCode();
            }}
          >
            <label className={LABEL} htmlFor="patient-otp">
              Code sent to {phone}
            </label>
            <input
              id="patient-otp"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              inputMode="numeric"
              autoComplete="one-time-code"
              className={`${FIELD} max-w-[12rem] tracking-[0.4em]`}
            />
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <button
                type="button"
                disabled={busy || resendIn > 0}
                onClick={() => void sendCode()}
                className="font-semibold text-sr-primary hover:underline disabled:text-sr-muted disabled:no-underline"
              >
                {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setStep('phone');
                  setError('');
                }}
                className="font-semibold text-sr-muted hover:underline"
              >
                Change number
              </button>
            </div>
            <div className="mt-5">
              <PrimaryButton type="submit" disabled={busy || code.length !== 6}>
                {busy ? 'Verifying…' : 'Verify'}
              </PrimaryButton>
            </div>
          </form>
        )}

        {step === 'details' && verified && (
          <form onSubmit={save}>
            <p className="mb-5 flex items-center gap-2 rounded-lg bg-sr-green-soft px-3 py-2 text-sm font-semibold text-sr-green">
              <CheckCircle2 size={16} /> {verified.phone} verified
            </p>
            {verified.alreadyYours && (
              <p className="mb-5 rounded-lg bg-sr-blue-soft px-3 py-2 text-sm text-sr-blue">
                This patient is already in {listName}. Saving updates their details.
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor="np-name">Full name</label>
                <input id="np-name" required value={form.name} onChange={set('name')} className={FIELD} />
              </div>
              <div>
                <label className={LABEL} htmlFor="np-dob">Date of birth</label>
                <input
                  id="np-dob"
                  type="date"
                  required
                  max={today}
                  value={form.dateOfBirth}
                  onChange={set('dateOfBirth')}
                  className={FIELD}
                />
              </div>
              <div>
                <label className={LABEL} htmlFor="np-gender">Gender</label>
                <select id="np-gender" required value={form.gender} onChange={set('gender')} className={FIELD}>
                  <option value="" disabled>
                    Select
                  </option>
                  {GENDER_OPTIONS.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor="np-email">Email</label>
                <input
                  id="np-email"
                  type="email"
                  required
                  value={form.email}
                  onChange={set('email')}
                  className={FIELD}
                />
              </div>
              <div>
                <label className={LABEL} htmlFor="np-height">Height (cm)</label>
                <input
                  id="np-height"
                  type="number"
                  required
                  min={30}
                  max={260}
                  step="0.1"
                  value={form.heightCm}
                  onChange={set('heightCm')}
                  className={FIELD}
                />
              </div>
              <div>
                <label className={LABEL} htmlFor="np-weight">Weight (kg)</label>
                <input
                  id="np-weight"
                  type="number"
                  required
                  min={2}
                  max={400}
                  step="0.1"
                  value={form.weightKg}
                  onChange={set('weightKg')}
                  className={FIELD}
                />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <PrimaryButton type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Add patient'}
              </PrimaryButton>
              <SecondaryButton onClick={() => router.push(backHref)} disabled={busy}>
                Cancel
              </SecondaryButton>
            </div>
          </form>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-sr-red-soft px-3 py-2 text-sm text-sr-red">
            {error}
          </p>
        )}

        {/*
          Invisible reCAPTCHA that Firebase phone sign-in requires. Its floating
          badge is hidden (globals.css), so Google's terms want this notice instead.
        */}
        <div id={RECAPTCHA_ID} />
        {step === 'phone' && (
          <p className="mt-4 text-[11px] text-sr-muted">
            Protected by reCAPTCHA. Google&apos;s{' '}
            <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer" className="underline">
              Privacy Policy
            </a>{' '}
            and{' '}
            <a href="https://policies.google.com/terms" target="_blank" rel="noreferrer" className="underline">
              Terms of Service
            </a>{' '}
            apply.
          </p>
        )}
      </section>
    </div>
  );
}

function Steps({ step }: { step: Step }) {
  const steps: { key: Step; label: string }[] = [
    { key: 'phone', label: 'Phone' },
    { key: 'otp', label: 'Verify' },
    { key: 'details', label: 'Details' },
  ];
  const at = steps.findIndex((s) => s.key === step);
  return (
    <ol className="mb-6 flex items-center gap-2 text-xs font-semibold">
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-center gap-2">
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-full ${
              i <= at ? 'bg-sr-primary text-white' : 'bg-sr-shelf text-sr-muted'
            }`}
          >
            {i + 1}
          </span>
          <span className={i <= at ? 'text-sr-ink' : 'text-sr-muted'}>{s.label}</span>
          {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-sr-line" />}
        </li>
      ))}
    </ol>
  );
}
