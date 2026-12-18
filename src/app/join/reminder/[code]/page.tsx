/**
 * Where Reminder's join link or QR lands - the same practice code
 * (SMA-REHAB-nnn) /join/{code} uses for the mobile app.
 *
 * Public: the visitor is a patient with no dashboard account. They confirm
 * whose Reminder this is, verify their phone with a one-time code, and send a
 * join request the physio accepts under Reminder → Join requests. The code is
 * shared with /join/{code}; only the flow here - phone verification, since
 * Reminder patients need no app - is Reminder's own.
 */

import type { Metadata } from 'next';
import { lookupReminderCode } from '@/lib/phase1/joinCodes';
import { requestReminderJoinAction } from '@/app/dashboard/physio/reminder/join-actions';
import { ReminderJoinForm } from './form';

export const dynamic = 'force-dynamic';

// The codes are sequential and name a clinician; keep them out of search indexes.
export const metadata: Metadata = {
  title: 'Join Reminder',
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  let found: Awaited<ReturnType<typeof lookupReminderCode>> = null;
  let failed = false;
  try {
    found = await lookupReminderCode(decodeURIComponent(code));
  } catch (error) {
    failed = true;
    console.error('[join-reminder] could not resolve a code', error);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-sr-page px-4 py-8">
      <div className="w-full max-w-[420px] rounded-2xl border border-sr-line bg-white px-7 py-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/branding/logo.png" alt="Smartan Rehab" className="mx-auto h-11 w-11 object-contain" />

        {failed ? (
          <Message title="Something went wrong at our end">
            We couldn&apos;t check this code just now. Your code is probably fine - please try again in a moment.
          </Message>
        ) : !found ? (
          <Message title="This code isn't active">
            Ask your physiotherapist for their current code, then open the link again.
          </Message>
        ) : (
          <>
            <h1 className="mt-5 text-center text-[22px] font-bold text-sr-ink">
              Join {found.physioName || 'your physiotherapist'}&apos;s Reminder
            </h1>
            {found.practiceName && <p className="mt-1 text-center text-sm text-sr-muted">{found.practiceName}</p>}
            <p className="mt-4 text-center font-mono text-lg font-semibold tracking-wide text-sr-primary-hover">
              {found.code}
            </p>
            <ReminderJoinForm
              code={found.code}
              defaultCountryCode={process.env.SMS_DEFAULT_COUNTRY_CODE || '+91'}
              submit={requestReminderJoinAction}
            />
          </>
        )}
      </div>
    </main>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="text-center">
      <h1 className="mt-5 text-[22px] font-bold text-sr-ink">{title}</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-sr-muted">{children}</p>
    </div>
  );
}
