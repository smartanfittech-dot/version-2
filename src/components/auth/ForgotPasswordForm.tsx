/**
 * Forgot Password Form
 *
 * Sends a Firebase password-reset email and lets Firebase's own hosted action
 * page handle setting the new password. That avoids needing this app's domain
 * registered as an authorized continue-URL host (a custom `/reset-password`
 * page would need that, and it cannot be verified from here) - this works
 * immediately on any domain the project already has, no extra Firebase
 * console configuration required.
 */

'use client';

import React from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '@/lib/firebase/client';

const INK = '#0e1f1a';
const MUTED = '#5b7a72';
const PLACEHOLDER = '#94a8a2';
const BORDER = '#e2eae7';
const GREEN = '#1f9d5a';
const BUTTON = '#0f4032';
const BUTTON_HOVER = '#0a3225';

const inputBase: React.CSSProperties = {
  width: '100%',
  padding: '0.85rem 1rem 0.85rem 2.9rem',
  border: `1px solid ${BORDER}`,
  borderRadius: '10px',
  color: INK,
  fontSize: '0.95rem',
  backgroundColor: '#ffffff',
  outline: 'none',
  transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
};

/** Same four codes SignInForm treats as "invalid credential" fold into one
 *  generic success message below - never telling a visitor whether an
 *  account exists for the email they typed. */
function messageForResetError(code: string): string | null {
  switch (code) {
    case 'auth/user-not-found':
      return null; // handled as success, not surfaced
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    default:
      return 'Could not send the reset link right now. Please try again.';
  }
}

export default function ForgotPasswordForm() {
  const [email, setEmail] = React.useState('');
  const [error, setError] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);
  const [sent, setSent] = React.useState(false);

  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      await sendPasswordResetEmail(auth, email);
      setSent(true);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const message = messageForResetError(code);
      // A missing account looks identical to a sent email - see the comment
      // on messageForResetError above.
      if (message === null) setSent(true);
      else setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const focusRing = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.style.borderColor = GREEN;
    e.target.style.boxShadow = `0 0 0 3px rgba(31, 157, 90, 0.12)`;
  };
  const blurRing = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.style.borderColor = BORDER;
    e.target.style.boxShadow = 'none';
  };

  if (sent) {
    return (
      <div>
        <div style={{ marginBottom: '1.75rem' }}>
          <h2
            className="font-bold"
            style={{
              fontSize: 'clamp(1.9rem, 2.4vw, 2.35rem)',
              color: INK,
              fontFamily: 'Poppins, sans-serif',
              lineHeight: 1.2,
              letterSpacing: '-0.02em',
              marginBottom: '0.6rem',
            }}
          >
            Check your email
          </h2>
          <p style={{ color: MUTED, fontSize: '0.95rem', lineHeight: 1.6, maxWidth: '420px' }}>
            If an account exists for <strong style={{ color: INK }}>{email}</strong>, we&apos;ve sent a
            link to reset the password. It can take a minute or two to arrive.
          </p>
        </div>
        <a
          href="/sign-in/physio"
          className="hover:underline font-medium"
          style={{ color: GREEN, fontSize: '0.9rem' }}
        >
          ← Back to sign in
        </a>
      </div>
    );
  }

  return (
    <div>
      <div style={{ marginBottom: '1.75rem' }}>
        <h2
          className="font-bold"
          style={{
            fontSize: 'clamp(1.9rem, 2.4vw, 2.35rem)',
            color: INK,
            fontFamily: 'Poppins, sans-serif',
            lineHeight: 1.2,
            letterSpacing: '-0.02em',
            marginBottom: '0.6rem',
          }}
        >
          Forgot your password?
        </h2>
        <p style={{ color: MUTED, fontSize: '0.95rem', lineHeight: 1.6, maxWidth: '420px' }}>
          Enter the email on your account and we&apos;ll send you a link to reset it.
        </p>
      </div>

      <form onSubmit={handleSubmit}>
        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fdeceb',
              border: '1px solid #f3b6b0',
              borderRadius: '10px',
              color: '#c0392b',
              fontSize: '0.875rem',
              marginBottom: '1.25rem',
            }}
          >
            {error}
          </div>
        )}

        <div style={{ marginBottom: '1.75rem' }}>
          <label
            htmlFor="email"
            className="block font-semibold"
            style={{ color: INK, fontSize: '0.9rem', marginBottom: '0.5rem' }}
          >
            Email
          </label>
          <div style={{ position: 'relative' }}>
            <span style={fieldIconStyle}>
              <IconMail />
            </span>
            <input
              type="email"
              id="email"
              name="email"
              placeholder="Enter your email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={inputBase}
              onFocus={focusRing}
              onBlur={blurRing}
              required
              disabled={isLoading}
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full flex items-center justify-center font-semibold"
          disabled={isLoading}
          style={{
            gap: '0.6rem',
            padding: '0.95rem',
            borderRadius: '10px',
            border: 'none',
            backgroundColor: isLoading ? '#4a6b5f' : BUTTON,
            color: '#ffffff',
            fontSize: '0.95rem',
            cursor: isLoading ? 'not-allowed' : 'pointer',
            transition: 'background-color 0.2s ease',
          }}
          onMouseEnter={(e) => {
            if (!isLoading) e.currentTarget.style.backgroundColor = BUTTON_HOVER;
          }}
          onMouseLeave={(e) => {
            if (!isLoading) e.currentTarget.style.backgroundColor = BUTTON;
          }}
        >
          {isLoading ? 'Sending...' : 'Send reset link'}
        </button>
      </form>

      <div style={{ marginTop: '1.5rem' }}>
        <a
          href="/sign-in/physio"
          className="hover:underline font-medium"
          style={{ color: GREEN, fontSize: '0.9rem' }}
        >
          ← Back to sign in
        </a>
      </div>
    </div>
  );
}

const fieldIconStyle: React.CSSProperties = {
  position: 'absolute',
  left: '1rem',
  top: '50%',
  transform: 'translateY(-50%)',
  color: PLACEHOLDER,
  display: 'flex',
  pointerEvents: 'none',
};

function IconMail() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-10 6L2 7" />
    </svg>
  );
}
