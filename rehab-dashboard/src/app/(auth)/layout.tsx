/**
 * Auth Layout
 * Shared layout for the authentication pages (sign-in, invitation acceptance)
 *
 * Left: full-bleed branding panel with curved edge, feature list and trust badge.
 * Right: the auth form (children).
 */

'use client';

import React, { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { audienceFor, type SignInAudience } from '@/shared/signInAudience';
import styles from './authLayout.module.css';

/* Curve shared by the clip-path (objectBoundingBox units) and the stroked
   outline (viewBox 0 0 100 100). Same numbers => the line sits exactly on the edge. */
const CURVE =
  'M0,0 L0.94,0 C0.975,0.14 0.965,0.33 0.905,0.55 C0.86,0.72 0.815,0.86 0.8,1 L0,1 Z';
const CURVE_100 =
  'M0,0 L94,0 C97.5,14 96.5,33 90.5,55 C86,72 81.5,86 80,100';

const ACCENT = '#2ecc71';
const PANEL_GRADIENT =
  'linear-gradient(155deg, #0a291f 0%, #0f3226 40%, #14402f 70%, #1a5340 100%)';

type Panel = {
  eyebrow: string | null;
  headline: { text: string; accent?: boolean }[];
  blurb: string;
  /* The admin comp puts the accent rule between headline and blurb; the
     physio comp puts it after the blurb. */
  rule: 'above-blurb' | 'below-blurb';
  image: { src: string; alt: string };
  features: { title: string; desc: string; icon: React.ReactNode }[];
  trust: { title: string; sub: string };
};

const COPY: Record<SignInAudience, Panel> = {
  admin: {
    eyebrow: null,
    headline: [
      { text: 'Recovery.' },
      { text: 'Guided.', accent: true },
      { text: 'Measured.' },
    ],
    blurb:
      'Smartan FitTech empowers healthcare professionals to deliver personalized rehabilitation with data-driven insights.',
    rule: 'above-blurb',
    image: {
      src: '/images/branding/docimagsigninnobg.png',
      alt: 'Admin with tablet',
    },
    features: [
      {
        title: 'Better Outcomes',
        desc: 'Track progress and improve patient recovery.',
        icon: <IconPeople />,
      },
      {
        title: 'Data-Driven Care',
        desc: 'Real-time analytics for smarter clinical decisions.',
        icon: <IconChart />,
      },
      {
        title: 'Secure & Compliant',
        desc: 'Enterprise-grade security to protect patient data.',
        icon: <IconShield />,
      },
    ],
    trust: {
      title: 'Trusted by Rehab Professionals',
      sub: 'Across clinics and hospitals',
    },
  },
  physio: {
  eyebrow: 'PHYSIOTHERAPY. POWERED BY DATA.',
  headline: [
    { text: 'Empowering' },
    { text: 'physios to deliver' },
    { text: 'better recovery.', accent: true },
  ],
  blurb:
    'Empowering physios with intelligent tools to track progress, personalize programs and optimize patient outcomes.',
  rule: 'below-blurb',
  image: {
    src: '/images/branding/physiologinpicnoimg.png',
    alt: 'Physiotherapist treating a patient',
  },
  features: [
    {
      title: 'Track Progress',
      desc: 'Monitor patient recovery in real-time with advanced analytics.',
      icon: <IconBars />,
    },
    {
      title: 'Personalize Programs',
      desc: 'Create and adjust therapy programs tailored to each patient.',
      icon: <IconClipboard />,
    },
    {
      title: 'Better Outcomes',
      desc: 'Data-driven insights to improve recovery and patient satisfaction.',
      icon: <IconShield />,
    },
  ],
  trust: {
    title: 'Trusted by Physiotherapy Professionals',
    sub: 'Delivering better care, every day.',
  },
  },
};

function AuthLayoutInner({ children }: { children: React.ReactNode }) {
  /*
   * There is no role picker here - the account decides the role. But /admin is
   * the admin's own entry point, and elsewhere the proxy put the path this
   * visitor was heading for in `?redirect=`, so an admin gets admin wording
   * instead of being told about programs. Presentation only; nothing about
   * signing in depends on it.
   */
  const copy = COPY[audienceFor(usePathname(), useSearchParams().get('redirect'))];

  const rule = (
    <div
      style={{
        width: '48px',
        height: '4px',
        borderRadius: '2px',
        backgroundColor: ACCENT,
        margin: 'clamp(1rem, 2.2vh, 1.6rem) 0',
      }}
    />
  );

  return (
    <div
      className="min-h-screen flex relative"
      style={{ backgroundColor: '#ffffff', overflow: 'hidden' }}
    >
      {/* ---------- Left: branding panel ---------- */}
      {/* zIndex keeps the curve's bulge painted over the white side, which
          follows it in the DOM and would otherwise clip it. */}
      <div className="hidden lg:block relative" style={{ flex: '0 0 47%', zIndex: 1 }}>
        {/* Clip path definition (scales with the panel) */}
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
          <defs>
            <clipPath id="auth-curve" clipPathUnits="objectBoundingBox">
              <path d={CURVE} />
            </clipPath>
            <pattern id="auth-dots" width="14" height="14" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.6" fill="#ffffff" />
            </pattern>
          </defs>
        </svg>

        {/* Green surface — extends past the panel so the curve can bulge outward */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            width: 'calc(100% + 90px)',
            background: PANEL_GRADIENT,
            clipPath: 'url(#auth-curve)',
            overflow: 'hidden',
            pointerEvents: 'none',
          }}
        >
          {/* Watermark hexagon */}
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            style={{
              position: 'absolute',
              top: '2%',
              left: '26%',
              width: '70%',
              opacity: 0.05,
              pointerEvents: 'none',
            }}
          >
            <path
              d="M50 4 L88 26 L88 74 L50 96 L12 74 L12 26 Z"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.5"
            />
            <path
              d="M50 20 L74 34 L74 66 L50 80 L26 66 L26 34 Z"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1"
            />
          </svg>

          {/* Dot grid */}
          <svg
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: '5%',
              right: '14%',
              width: '120px',
              height: '90px',
              opacity: 0.16,
              pointerEvents: 'none',
            }}
          >
            <rect width="120" height="90" fill="url(#auth-dots)" />
          </svg>

          {/* Whoever we are talking to, bleeding off the bottom edge */}
          <img
            src={copy.image.src}
            alt={copy.image.alt}
            className={styles.heroImage}
            style={{
              position: 'absolute',
              right: '6%',
              bottom: 0,
              width: 'auto',
              objectFit: 'contain',
              objectPosition: 'bottom center',
              pointerEvents: 'none',
            }}
          />
        </div>

        {/* Curve outline + glow */}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            inset: 0,
            width: 'calc(100% + 90px)',
            height: '100%',
            pointerEvents: 'none',
          }}
        >
          <path
            d={CURVE_100}
            fill="none"
            stroke={ACCENT}
            strokeWidth="7"
            vectorEffect="non-scaling-stroke"
            opacity="0.16"
          />
          <path
            d={CURVE_100}
            fill="none"
            stroke="#9ef2b4"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            opacity="0.7"
          />
        </svg>

        {/* ---------- Panel content ---------- */}
        <div className={`relative flex flex-col ${styles.content}`} style={{ zIndex: 2 }}>
          {/* Logo */}
          <div className="flex items-center" style={{ gap: '0.75rem' }}>
            <img
              src="/images/branding/logo.png"
              alt="Smartan Fittech Logo"
              style={{ width: '40px', height: '40px', objectFit: 'contain' }}
            />
            <div className="flex items-center" style={{ gap: '0.4rem' }}>
              <span
                className="font-bold"
                style={{ color: '#ffffff', fontSize: '1.15rem', letterSpacing: '0.03em' }}
              >
                SMARTAN
              </span>
              <span
                className="font-bold"
                style={{ color: ACCENT, fontSize: '1.15rem', letterSpacing: '0.03em' }}
              >
                FITTECH
              </span>
            </div>
          </div>

          {/* Headline block */}
          <div className={styles.headlineBlock}>
            {copy.eyebrow && (
              <span
                className={`inline-flex items-center font-semibold ${styles.eyebrow}`}
                style={{
                  gap: '0.5rem',
                  padding: '0.45rem 0.9rem',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(46, 204, 113, 0.12)',
                  border: '1px solid rgba(46, 204, 113, 0.28)',
                  color: ACCENT,
                  fontSize: '0.72rem',
                  letterSpacing: '0.08em',
                }}
              >
                <IconShield size={14} />
                {copy.eyebrow}
              </span>
            )}

            <h1
              className={`font-bold ${styles.headline}`}
              style={{
                lineHeight: 1.12,
                letterSpacing: '-0.03em',
                color: '#ffffff',
                margin: 0,
              }}
            >
              {copy.headline.map((line, i) => (
                <React.Fragment key={line.text}>
                  {i > 0 && <br />}
                  <span style={line.accent ? { color: ACCENT } : undefined}>{line.text}</span>
                </React.Fragment>
              ))}
            </h1>

            {copy.rule === 'above-blurb' && rule}

            <p
              className={styles.blurb}
              style={{
                color: '#c2d4ce',
                maxWidth: '340px',
                marginTop: copy.rule === 'above-blurb' ? 0 : 'clamp(1rem, 2.2vh, 1.6rem)',
              }}
            >
              {copy.blurb}
            </p>

            {copy.rule === 'below-blurb' && rule}
          </div>

          {/* Features */}
          <div
            className={`flex flex-col ${styles.features}`}
            style={{ marginTop: copy.rule === 'below-blurb' ? 0 : 'clamp(1.5rem, 3.5vh, 2.5rem)' }}
          >
            {copy.features.map((f) => (
              <div key={f.title} className="flex items-start" style={{ gap: '0.9rem' }}>
                <span
                  className={`flex items-center justify-center ${styles.featureIcon}`}
                  style={{
                    flex: '0 0 auto',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(46, 204, 113, 0.1)',
                    border: '1px solid rgba(46, 204, 113, 0.32)',
                    color: ACCENT,
                  }}
                >
                  {f.icon}
                </span>
                <span className={styles.featureText}>
                  <span
                    className="block font-semibold"
                    style={{ color: '#ffffff', fontSize: '0.95rem', marginBottom: '0.2rem' }}
                  >
                    {f.title}
                  </span>
                  <span className={`block ${styles.featureDesc}`} style={{ color: '#9db4ad' }}>
                    {f.desc}
                  </span>
                </span>
              </div>
            ))}
          </div>

          {/* Trust badge, pinned to the bottom */}
          <div
            className={`flex items-center ${styles.trust}`}
            style={{
              gap: '0.75rem',
              alignSelf: 'flex-start',
              borderRadius: '14px',
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.13)',
              backdropFilter: 'blur(6px)',
            }}
          >
            <span
              className="flex items-center justify-center"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '50%',
                backgroundColor: 'rgba(46, 204, 113, 0.16)',
                color: ACCENT,
              }}
            >
              <IconShield size={17} />
            </span>
            <span>
              <span
                className="block font-semibold"
                style={{ color: '#ffffff', fontSize: '0.85rem' }}
              >
                {copy.trust.title}
              </span>
              <span className="block" style={{ color: '#9db4ad', fontSize: '0.75rem' }}>
                {copy.trust.sub}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* ---------- Right: auth form ---------- */}
      <div
        className={`flex-1 flex items-center justify-center relative ${styles.formSide}`}
        style={{ backgroundColor: '#ffffff' }}
      >
        {/* Decorative rings */}
        <svg
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '-160px',
            right: '-140px',
            width: '420px',
            height: '420px',
            opacity: 0.5,
            pointerEvents: 'none',
          }}
          viewBox="0 0 200 200"
        >
          <circle cx="100" cy="100" r="99" fill="none" stroke="#e6efe9" strokeWidth="1" />
          <circle cx="100" cy="100" r="72" fill="none" stroke="#e6efe9" strokeWidth="1" />
        </svg>
        <svg
          aria-hidden="true"
          style={{
            position: 'absolute',
            bottom: '-180px',
            right: '-120px',
            width: '460px',
            height: '460px',
            opacity: 0.5,
            pointerEvents: 'none',
          }}
          viewBox="0 0 200 200"
        >
          <circle cx="100" cy="100" r="99" fill="none" stroke="#e6efe9" strokeWidth="1" />
          <circle cx="100" cy="100" r="66" fill="none" stroke="#e6efe9" strokeWidth="1" />
        </svg>

        <div className="w-full relative" style={{ maxWidth: '510px', zIndex: 1 }}>
          {children}
        </div>
      </div>
    </div>
  );
}

/* ---------- Icons ---------- */

function IconPeople({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function IconChart({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3v18h18" />
      <path d="M7 15l4-5 3 3 5-6" />
    </svg>
  );
}

function IconBars({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 20V12M12 20V5M18 20v-6" />
    </svg>
  );
}

function IconClipboard({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1" />
      <path d="M9 11h6M9 15h4" />
    </svg>
  );
}

function IconShield({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

/**
 * `useSearchParams` opts this layout into client-side rendering, which Next
 * requires be wrapped in Suspense - without it every route under (auth) fails
 * to prerender at build time.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <AuthLayoutInner>{children}</AuthLayoutInner>
    </Suspense>
  );
}
