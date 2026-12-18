'use client';

/**
 * The "join as a physiotherapist" form.
 *
 * Two shapes, decided on the server:
 *
 *  - New invitee: they choose a password. The account and the /physios record
 *    are created, then they are signed straight in and land on their
 *    dashboard - joining and signing in should not be two separate chores.
 *
 *  - Address Firebase already knows: no password field at all. They keep the
 *    password they have, and are sent to sign-in afterwards. An emailed link
 *    must never be a way to overwrite an existing account's credentials.
 */

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from '@/lib/auth/clientSession';
import type { AcceptState } from '@/app/dashboard/admin/physiotherapists/invitation-actions';

const INK = '#0e1f1a';
const MUTED = '#5b7a72';
const BORDER = '#e2eae7';
const GREEN = '#1f9d5a';
const BUTTON = '#0f4032';

const inputBase: React.CSSProperties = {
  width: '100%',
  padding: '0.85rem 1rem',
  border: `1px solid ${BORDER}`,
  borderRadius: '10px',
  color: INK,
  fontSize: '0.95rem',
  backgroundColor: '#ffffff',
  outline: 'none',
  transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
};

export function AcceptInvitation({
  token,
  email,
  name: invitedName,
  existingAccount,
  accept,
}: {
  token: string;
  email: string;
  name: string;
  existingAccount: boolean;
  /** A doctor joins specific patients; a physiotherapist joins a practice. */
  accept: (token: string, name: string, password: string) => Promise<AcceptState>;
}) {
  const router = useRouter();
  const [name, setName] = useState(invitedName);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  /** Show both password fields as text, so a typo can be seen before it is the password. */
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [joined, setJoined] = useState(false);
  const [landing, setLanding] = useState('/sign-in/physio');
  const [pending, startTransition] = useTransition();

  const focusRing = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.style.borderColor = GREEN;
    e.target.style.boxShadow = '0 0 0 3px rgba(31, 157, 90, 0.12)';
  };
  const blurRing = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.style.borderColor = BORDER;
    e.target.style.boxShadow = 'none';
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) return setError('Enter your name.');
    if (!existingAccount) {
      if (password.length < 8) return setError('Choose a password of at least 8 characters.');
      if (password !== confirm) return setError('Those passwords do not match.');
    }

    startTransition(async () => {
      const result = await accept(token, name, password);
      if (!result.ok) return setError(result.message);

      // Remember where to send them once signed in.
      const home = result.role === 'doctor' ? '/dashboard/admin' : '/dashboard/physio';

      if (existingAccount) {
        setLanding(home);
        // Their password is their own; we have nothing to sign in with.
        setJoined(true);
        return;
      }

      // The account was just created with this password, so take them in.
      try {
        await signIn(email, password);
        router.push(home);
      } catch {
        setLanding(home);
        // The account exists either way - sign-in can be retried by hand.
        setJoined(true);
      }
    });
  };

  if (joined) {
    return (
      <div style={{ maxWidth: '26rem' }}>
        <h1 style={{ fontSize: '1.6rem', fontWeight: 700, color: INK, marginBottom: '0.5rem' }}>
          You&apos;re all set
        </h1>
        <p style={{ color: MUTED, fontSize: '0.95rem', marginBottom: '1.5rem' }}>
          Your physiotherapist account for <strong style={{ color: INK }}>{email}</strong> is ready.
          Sign in to get started.
        </p>
        <a
          href={`/sign-in/physio?redirect=${encodeURIComponent(landing)}`}
          style={{
            display: 'block',
            textAlign: 'center',
            padding: '0.9rem 1rem',
            borderRadius: '10px',
            backgroundColor: BUTTON,
            color: '#ffffff',
            fontWeight: 600,
            fontSize: '0.95rem',
          }}
        >
          Sign in
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={submit} style={{ maxWidth: '26rem' }}>
      <h1 style={{ fontSize: '1.6rem', fontWeight: 700, color: INK, marginBottom: '0.4rem' }}>
        Join as a physiotherapist
      </h1>
      <p style={{ color: MUTED, fontSize: '0.95rem', marginBottom: '1.5rem' }}>
        {existingAccount
          ? 'You already have a Smartan account. Confirm your name to accept.'
          : 'Set a password to finish creating your account.'}
      </p>

      {error && (
        <p
          style={{
            fontSize: '0.875rem',
            color: '#b42318',
            backgroundColor: '#fef3f2',
            border: '1px solid #fecdc9',
            borderRadius: '10px',
            padding: '0.7rem 0.9rem',
            marginBottom: '1rem',
          }}
        >
          {error}
        </p>
      )}

      <div style={{ display: 'grid', gap: '1rem' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: INK, marginBottom: '0.4rem' }}>
            Email
          </label>
          {/* Fixed: the invitation was issued to this address. */}
          <input
            value={email}
            readOnly
            style={{ ...inputBase, backgroundColor: '#f6f9f8', color: MUTED }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: INK, marginBottom: '0.4rem' }}>
            Your name
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onFocus={focusRing}
            onBlur={blurRing}
            placeholder="Your full name"
            style={inputBase}
            autoFocus
          />
        </div>

        {!existingAccount && (
          <>
            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: INK, marginBottom: '0.4rem' }}>
                Password
              </label>
              <PasswordInput
                value={password}
                onChange={setPassword}
                shown={showPassword}
                onToggle={() => setShowPassword((v) => !v)}
                onFocus={focusRing}
                onBlur={blurRing}
                placeholder="At least 8 characters"
                autoComplete="new-password"
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, color: INK, marginBottom: '0.4rem' }}>
                Confirm password
              </label>
              <PasswordInput
                value={confirm}
                onChange={setConfirm}
                shown={showPassword}
                onToggle={() => setShowPassword((v) => !v)}
                onFocus={focusRing}
                onBlur={blurRing}
                autoComplete="new-password"
              />
            </div>
          </>
        )}
      </div>

      <button
        type="submit"
        disabled={pending}
        style={{
          width: '100%',
          marginTop: '1.5rem',
          padding: '0.9rem 1rem',
          borderRadius: '10px',
          backgroundColor: BUTTON,
          color: '#ffffff',
          fontWeight: 600,
          fontSize: '0.95rem',
          border: 'none',
          cursor: pending ? 'default' : 'pointer',
          opacity: pending ? 0.65 : 1,
        }}
      >
        {pending ? 'Setting up…' : 'Join as physiotherapist'}
      </button>

      <p style={{ fontSize: '0.8rem', color: MUTED, textAlign: 'center', marginTop: '1rem' }}>
        This invitation expires 24 hours after it was sent.
      </p>
    </form>
  );
}

/** A password field with an eye button to show or hide what was typed. */
function PasswordInput({
  value,
  onChange,
  shown,
  onToggle,
  onFocus,
  onBlur,
  placeholder,
  autoComplete,
}: {
  value: string;
  onChange: (value: string) => void;
  shown: boolean;
  onToggle: () => void;
  onFocus: (e: React.FocusEvent<HTMLInputElement>) => void;
  onBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <div style={{ position: 'relative' }}>
      <input
        type={shown ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={placeholder}
        autoComplete={autoComplete}
        style={{ ...inputBase, paddingRight: '2.9rem' }}
      />
      <button
        type="button"
        onClick={onToggle}
        aria-label={shown ? 'Hide password' : 'Show password'}
        title={shown ? 'Hide password' : 'Show password'}
        style={{
          position: 'absolute',
          right: '0.75rem',
          top: '50%',
          transform: 'translateY(-50%)',
          display: 'flex',
          padding: '0.25rem',
          background: 'none',
          border: 'none',
          color: MUTED,
          cursor: 'pointer',
        }}
      >
        <EyeIcon off={shown} />
      </button>
    </div>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}
