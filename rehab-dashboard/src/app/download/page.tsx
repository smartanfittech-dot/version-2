/**
 * Where a "get the app" QR lands - a plain public page with the two store
 * links, nothing patient- or physio-specific. Unlike `/join/[code]`, there is
 * no per-visitor data here, so it is safe to index and never changes per
 * request.
 *
 * The store links are fixed here rather than read from env: they're the
 * app's own listings, not an environment-specific setting, and a page that
 * depends on env is only as reliable as the last server restart.
 */

import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Get the Smartan Rehab app',
  description: 'Download the Smartan Rehab app for Android or iOS.',
};

const ANDROID_URL = 'https://play.google.com/store/apps/details?id=com.smartan.smartanrehab';
const IOS_URL = 'https://apps.apple.com/in/app/smartan-rehab/id6820070936';

const INK = '#0e1f1a';
const MUTED = '#5b7a72';

function AppleLogo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.365 1.43c0 1.14-.468 2.1-1.14 2.82-.75.8-1.98 1.42-2.97 1.34-.12-1.1.42-2.25 1.08-2.97.78-.86 2.07-1.49 3.03-1.19zM20.1 17.19c-.39.9-.86 1.76-1.44 2.56-.78 1.07-1.68 2.4-3.06 2.42-1.2.02-1.56-.78-3.24-.78-1.68 0-2.1.76-3.24.8-1.32.05-2.34-1.44-3.12-2.5-1.62-2.21-2.88-6.24-1.2-8.97.84-1.36 2.34-2.23 3.96-2.25 1.26-.02 2.46.85 3.24.85.78 0 2.22-1.05 3.78-.9.65.03 2.46.26 3.63 1.97-.09.06-2.16 1.26-2.13 3.76.03 2.98 2.61 3.97 2.64 3.98-.02.07-.42 1.43-1.38 2.84z" />
    </svg>
  );
}

function PlayLogo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4.5 2.6a1 1 0 0 0-.5.87v17.06a1 1 0 0 0 .5.87l9.9-9.4-9.9-9.4z" fill="#00D5FF" />
      <path d="M16.8 10.7 4.5 2.6l9.9 9.4z" fill="#00F076" transform="translate(-2.3 1.4)" />
      <path d="M4.5 21.4 16.8 13.3l2.9 1.74-13 6.84a1 1 0 0 1-2.2-.48z" fill="#FF3A44" />
      <path d="M4.5 2.6 16.8 10.7l2.9-1.74L6.7 2.12A1 1 0 0 0 4.5 2.6z" fill="#FFCA28" />
    </svg>
  );
}

export default function Page() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem',
        backgroundColor: '#f6faf8',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          backgroundColor: '#ffffff',
          border: '1px solid #e2eae7',
          borderRadius: '18px',
          padding: '2rem 1.75rem',
          textAlign: 'center',
        }}
      >
        <img
          src="/images/branding/logo.png"
          alt="Smartan Fittech"
          style={{ width: '44px', height: '44px', objectFit: 'contain', margin: '0 auto' }}
        />

        <h1 style={{ fontSize: '1.4rem', fontWeight: 700, color: INK, margin: '1.25rem 0 0.6rem' }}>
          Get the Smartan Rehab app
        </h1>
        <p style={{ color: MUTED, fontSize: '0.95rem', lineHeight: 1.6, margin: '0 0 1.5rem' }}>
          Your physiotherapist assigns exercises in the app. Download it for your phone below.
        </p>

        <div style={{ display: 'grid', gap: '0.75rem' }}>
          <a
            href={ANDROID_URL}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.65rem',
              padding: '0.95rem',
              borderRadius: '10px',
              backgroundColor: '#0f4032',
              color: '#ffffff',
              fontWeight: 600,
              fontSize: '0.95rem',
              textDecoration: 'none',
            }}
          >
            <PlayLogo />
            Download for Android
          </a>
          <a
            href={IOS_URL}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.65rem',
              padding: '0.95rem',
              borderRadius: '10px',
              border: '1px solid #0f4032',
              color: '#0f4032',
              fontWeight: 600,
              fontSize: '0.95rem',
              textDecoration: 'none',
            }}
          >
            <AppleLogo />
            Download for iOS
          </a>
        </div>
      </div>
    </main>
  );
}
