/**
 * Where a scanned practice-code QR lands.
 *
 * Public: the visitor is a patient, who has no dashboard account and never
 * will. The page confirms whose practice the code belongs to - the same
 * confirmation step docs/MOBILE_CONTRACT.md asks the app for - and then hands
 * the code to the app.
 *
 * An unknown or retired code renders a plain explanation rather than a 404,
 * which would read as "this site is broken" when the real answer is "that code
 * was rotated".
 */

import type { Metadata } from 'next';
import { lookupCodeForLanding } from '@/lib/patients/physioCodes';
import { ANDROID_APP_URL, IOS_APP_URL, appJoinLink } from '@/config/mobileApp';

export const dynamic = 'force-dynamic';

/*
 * Kept out of search indexes. The codes are sequential, so an indexed page is
 * an enumerable list, and each one names a clinician and where they work.
 */
export const metadata: Metadata = {
  title: 'Join your physiotherapist',
  robots: { index: false, follow: false },
};

const INK = '#0e1f1a';
const MUTED = '#5b7a72';
const GREEN = '#1f9d5a';
const BUTTON = '#0f4032';

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  /*
   * This route is public and its codes are sequential, so it is walked by
   * strangers and crawlers with whatever segment they like. A malformed code
   * is not an error condition - it is an unknown code, which already has a
   * page. Anything thrown here would render Next's generic error instead,
   * and there is no error boundary above us to soften it.
   */
  let found: Awaited<ReturnType<typeof lookupCodeForLanding>> = null;
  /*
   * A lookup that THREW is not the same as a code that is unknown, and must
   * not be reported as one. Telling a patient during a Firestore outage that
   * their code isn't active sends them to phone their physiotherapist, who
   * reads back the same correct code, and neither of them learns anything.
   */
  let failed = false;
  try {
    found = await lookupCodeForLanding(code);
  } catch (error) {
    failed = true;
    console.error('[join] could not resolve a code', error);
  }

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

        {failed ? (
          <>
            <h1
              style={{
                fontSize: '1.4rem',
                fontWeight: 700,
                color: INK,
                margin: '1.25rem 0 0.6rem',
              }}
            >
              Something went wrong at our end
            </h1>
            <p style={{ color: MUTED, fontSize: '0.95rem', lineHeight: 1.6 }}>
              We couldn&apos;t check this code just now. Your code is probably fine -
              please try again in a moment.
            </p>
          </>
        ) : !found ? (
          <>
            <h1
              style={{
                fontSize: '1.4rem',
                fontWeight: 700,
                color: INK,
                margin: '1.25rem 0 0.6rem',
              }}
            >
              This code isn&apos;t active
            </h1>
            <p style={{ color: MUTED, fontSize: '0.95rem', lineHeight: 1.6 }}>
              Ask your physiotherapist for their current code, then scan again.
            </p>
          </>
        ) : (
          <>
            <h1
              style={{
                fontSize: '1.4rem',
                fontWeight: 700,
                color: INK,
                margin: '1.25rem 0 0.35rem',
              }}
            >
              Join {found.physioName || 'your physiotherapist'}
            </h1>
            {found.practiceName && (
              <p style={{ color: MUTED, fontSize: '0.95rem' }}>{found.practiceName}</p>
            )}

            <p
              style={{
                margin: '1.5rem 0',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: '1.5rem',
                fontWeight: 700,
                letterSpacing: '0.02em',
                color: GREEN,
                wordBreak: 'break-all',
              }}
            >
              {found.code}
            </p>

            <a
              href={appJoinLink(found.code)}
              style={{
                display: 'block',
                padding: '0.9rem',
                borderRadius: '10px',
                backgroundColor: BUTTON,
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '0.95rem',
                textDecoration: 'none',
              }}
            >
              Open in the Smartan app
            </a>

            {(IOS_APP_URL || ANDROID_APP_URL) && (
              <>
                <p style={{ color: MUTED, fontSize: '0.8rem', margin: '1.25rem 0 0.6rem' }}>
                  Don&apos;t have the app yet?
                </p>
                <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center' }}>
                  {IOS_APP_URL && (
                    <a
                      href={IOS_APP_URL}
                      style={{
                        flex: 1,
                        padding: '0.7rem',
                        borderRadius: '10px',
                        border: '1px solid #e2eae7',
                        color: INK,
                        fontSize: '0.85rem',
                        fontWeight: 500,
                        textDecoration: 'none',
                      }}
                    >
                      App Store
                    </a>
                  )}
                  {ANDROID_APP_URL && (
                    <a
                      href={ANDROID_APP_URL}
                      style={{
                        flex: 1,
                        padding: '0.7rem',
                        borderRadius: '10px',
                        border: '1px solid #e2eae7',
                        color: INK,
                        fontSize: '0.85rem',
                        fontWeight: 500,
                        textDecoration: 'none',
                      }}
                    >
                      Google Play
                    </a>
                  )}
                </div>
              </>
            )}

            <p style={{ color: MUTED, fontSize: '0.78rem', marginTop: '1.5rem', lineHeight: 1.6 }}>
              Or open the Smartan app and enter the code above.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
