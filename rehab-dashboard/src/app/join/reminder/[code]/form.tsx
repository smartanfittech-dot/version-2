/**
 * The patient's side of joining Reminder: name and phone, the one-time code,
 * then the request. See `src/lib/phase1/joinCodes.ts`.
 */

'use client';

import React, { useEffect, useState } from 'react';
import { authMessage, usePhoneOtp } from '@/lib/auth/phoneOtp';
import { CheckCircle2 } from '@/components/icons';
import type { JoinOutcome } from '@/lib/phase1/joinCodes';

const RECAPTCHA_ID = 'reminder-join-recaptcha';
const RESEND_SECONDS = 30;

const FIELD =
  'w-full rounded-lg border border-sr-control bg-white px-3 py-2.5 text-sm text-sr-ink outline-none placeholder:text-sr-muted focus:border-sr-primary focus:ring-2 focus:ring-sr-primary/20';
const LABEL = 'mb-1.5 block text-[13px] font-semibold text-sr-ink';
const BUTTON =
  'w-full rounded-lg bg-sr-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sr-primary-hover disabled:opacity-60';

const DONE: Record<JoinOutcome, string> = {
  requested: 'Request sent. Your physiotherapist will accept you shortly.',
  already_pending: 'Your request is already waiting. Your physiotherapist will accept you shortly.',
  already_joined: 'You are already in this Reminder. Nothing more to do.',
};

export function ReminderJoinForm({
  code,
  defaultCountryCode,
  submit,
}: {
  code: string;
  defaultCountryCode: string;
  submit: (
    code: string,
    idToken: string,
    name: string
  ) => Promise<{ ok: true; outcome: JoinOutcome } | { ok: false; message: string }>;
}) {
  const otp = usePhoneOtp(RECAPTCHA_ID);
  const [step, setStep] = useState<'phone' | 'otp' | 'done'>('phone');
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const digits = number.replace(/[\s()-]/g, '');
  const dial = defaultCountryCode.startsWith('+') ? defaultCountryCode : `+${defaultCountryCode}`;
  const phone = digits.startsWith('+') ? digits : `${dial}${digits.replace(/^0+/, '')}`;

  const sendCode = async () => {
    setError('');
    if (!name.trim()) return setError('Enter your name.');
    if (!/^\+\d{8,15}$/.test(phone)) return setError('Enter your mobile number.');
    setBusy(true);
    try {
      await otp.send(phone);
      setOtpCode('');
      setStep('otp');
      setResendIn(RESEND_SECONDS);
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setError('');
    if (!/^\d{6}$/.test(otpCode)) return setError('Enter the 6-digit code.');
    setBusy(true);
    try {
      const token = await otp.confirm(otpCode);
      const result = await submit(code, token, name);
      if (!result.ok) return setError(result.message);
      setDone(DONE[result.outcome]);
      setStep('done');
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6 text-left">
      {step === 'phone' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode();
          }}
          className="space-y-4"
        >
          <div>
            <label className={LABEL} htmlFor="rj-name">Your name</label>
            <input id="rj-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} className={FIELD} />
          </div>
          <div>
            <label className={LABEL} htmlFor="rj-phone">Mobile number</label>
            <input
              id="rj-phone"
              type="tel"
              inputMode="tel"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              placeholder={`${dial} 98765 43210`}
              className={FIELD}
            />
            <p className="mt-1.5 text-xs text-sr-muted">We&apos;ll text you a 6-digit code.</p>
          </div>
          <button type="submit" disabled={busy} className={BUTTON}>
            {busy ? 'Sending…' : 'Send code'}
          </button>
        </form>
      )}

      {step === 'otp' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
          className="space-y-3"
        >
          <label className={LABEL} htmlFor="rj-otp">Code sent to {phone}</label>
          <input
            id="rj-otp"
            autoFocus
            value={otpCode}
            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            className={`${FIELD} text-center tracking-[0.4em]`}
          />
          <div className="flex justify-between text-xs">
            <button
              type="button"
              disabled={busy || resendIn > 0}
              onClick={() => void sendCode()}
              className="font-semibold text-sr-primary hover:underline disabled:text-sr-muted disabled:no-underline"
            >
              {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
            </button>
            <button type="button" disabled={busy} onClick={() => setStep('phone')} className="font-semibold text-sr-muted hover:underline">
              Change number
            </button>
          </div>
          <button type="submit" disabled={busy || otpCode.length !== 6} className={BUTTON}>
            {busy ? 'Verifying…' : 'Verify and join'}
          </button>
        </form>
      )}

      {step === 'done' && (
        <p className="flex items-start gap-2 rounded-lg bg-sr-green-soft px-3 py-3 text-sm font-semibold text-sr-green">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> {done}
        </p>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-sr-red-soft px-3 py-2 text-sm text-sr-red">
          {error}
        </p>
      )}

      {/* Invisible reCAPTCHA Firebase phone sign-in requires; its badge is hidden in globals.css. */}
      <div id={RECAPTCHA_ID} />
      {step !== 'done' && (
        <p className="mt-4 text-center text-[11px] text-sr-muted">
          Protected by reCAPTCHA. Google&apos;s{' '}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer" className="underline">
            Privacy Policy
          </a>{' '}
          and{' '}
          <a href="https://policies.google.com/terms" target="_blank" rel="noreferrer" className="underline">
            Terms
          </a>{' '}
          apply.
        </p>
      )}
    </div>
  );
}
