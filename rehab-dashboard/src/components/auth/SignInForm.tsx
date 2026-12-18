/**
 * Sign-In Form
 *
 * One form for everyone, rendered at /sign-in/physio and /sign-in/admin. There is
 * no role picker - the role comes from the account's own token claim, so
 * choosing one here would mean nothing. The copy follows the route and
 * `?redirect=` (see `audienceFor`), so an admin is not told about managing
 * programs.
 */

'use client';

import React, { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { getDashboardPath } from '@/config/rbac';
import { signIn } from '@/lib/auth/clientSession';
import { audienceFor } from '@/shared/signInAudience';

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

function SignInFormInner({ showGoogle }: { showGoogle: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [showPassword, setShowPassword] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);
  const audience = audienceFor(usePathname(), searchParams.get('redirect'));

  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      // The role comes back from the user's token claim, so every account
      // lands on the dashboard its own role maps to, whichever page it used.
      const user = await signIn(email, password);

      const redirect = searchParams.get('redirect');
      router.push(redirect || getDashboardPath(user.userType));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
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
          Welcome back <span aria-hidden="true">👋</span>
        </h2>
        <p style={{ color: MUTED, fontSize: '0.95rem', lineHeight: 1.6, maxWidth: '420px' }}>
          {audience === 'admin'
            ? 'Sign in to your admin dashboard to invite physiotherapists and track patient outcomes.'
            : 'Sign in to access your dashboard, manage programs and track patient progress.'}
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

        {/* Email */}
        <div style={{ marginBottom: '1.25rem' }}>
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

        {/* Password */}
        <div style={{ marginBottom: '1.75rem' }}>
          <div className="flex items-center justify-between" style={{ marginBottom: '0.5rem' }}>
            <label htmlFor="password" className="font-semibold" style={{ color: INK, fontSize: '0.9rem' }}>
              Password
            </label>
            <a
              href="/forgot-password"
              className="hover:underline font-medium"
              style={{ color: GREEN, fontSize: '0.85rem' }}
            >
              Forgot password?
            </a>
          </div>
          <div style={{ position: 'relative' }}>
            <span style={fieldIconStyle}>
              <IconLock />
            </span>
            <input
              type={showPassword ? 'text' : 'password'}
              id="password"
              name="password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ ...inputBase, paddingRight: '3rem' }}
              onFocus={focusRing}
              onBlur={blurRing}
              required
              disabled={isLoading}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              style={{
                position: 'absolute',
                right: '1rem',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: PLACEHOLDER,
                display: 'flex',
                padding: 0,
              }}
            >
              <IconEye off={showPassword} />
            </button>
          </div>
        </div>

        {/* Submit */}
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
          {isLoading ? 'Signing In...' : 'Sign In'}
          {!isLoading && <IconArrowRight />}
        </button>

        {showGoogle && (
          <>
            {/* Divider */}
            <div className="relative" style={{ margin: '1.5rem 0' }}>
              <div
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: 0,
                  right: 0,
                  height: '1px',
                  backgroundColor: BORDER,
                }}
              />
              <div className="relative text-center">
                <span
                  style={{
                    backgroundColor: '#ffffff',
                    padding: '0 1rem',
                    color: PLACEHOLDER,
                    fontSize: '0.85rem',
                  }}
                >
                  or
                </span>
              </div>
            </div>

            {/* Google */}
            <button
              type="button"
              className="w-full flex items-center justify-center font-semibold"
              style={{
                gap: '0.75rem',
                padding: '0.9rem',
                borderRadius: '10px',
                border: `1px solid ${BORDER}`,
                backgroundColor: '#ffffff',
                color: INK,
                fontSize: '0.95rem',
                cursor: 'pointer',
                transition: 'background-color 0.2s ease, border-color 0.2s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = '#c9d8d3';
                e.currentTarget.style.backgroundColor = '#fafcfb';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = BORDER;
                e.currentTarget.style.backgroundColor = '#ffffff';
              }}
            >
              <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"
                />
                <path
                  fill="#34A853"
                  d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z"
                />
                <path
                  fill="#FBBC05"
                  d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.96H.957C.347 6.175 0 7.55 0 9s.348 2.825.957 4.04l3.007-2.333z"
                />
                <path
                  fill="#EA4335"
                  d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.96L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
                />
              </svg>
              Sign in with Google
            </button>
          </>
        )}
      </form>

      {/* Privacy */}
      <div
        className="flex items-center"
        style={{ gap: '0.5rem', marginTop: '1.5rem', color: MUTED, fontSize: '0.82rem' }}
      >
        <span style={{ color: GREEN, display: 'flex', flex: '0 0 auto' }}>
          <IconShieldSmall />
        </span>
        <span>
          By signing in, you agree to our{' '}
          <a href="/privacy" className="hover:underline font-medium" style={{ color: GREEN }}>
            Privacy Policy
          </a>
          .
        </span>
      </div>

    </div>
  );
}

/* ---------- Bits ---------- */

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

function IconLock() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function IconEye({ off }: { off: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {off ? (
        <>
          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
          <line x1="1" y1="1" x2="23" y2="23" />
        </>
      ) : (
        <>
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}

function IconArrowRight() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function IconShieldSmall() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

/**
 * `useSearchParams` opts the tree into client-side rendering, so Next needs a
 * Suspense boundary above it or the prerender of this route fails at build.
 */
export default function SignInForm({ showGoogle = true }: { showGoogle?: boolean }) {
  return (
    <Suspense
      fallback={
        <div style={{ color: MUTED, fontSize: '0.95rem', padding: '2rem 0' }}>Loading...</div>
      }
    >
      <SignInFormInner showGoogle={showGoogle} />
    </Suspense>
  );
}
