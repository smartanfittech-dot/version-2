/**
 * Reminder → Join requests: this physio's join code - the same practice code
 * (SMA-REHAB-nnn) the main dashboard uses - and the patients waiting on it.
 *
 * Patients can land here through either of two channels that share the same
 * code: Reminder's own phone-verified web page (`/join/reminder/{code}`), and
 * the main dashboard's app-based flow (an entry in the patient's own
 * `physios` array, same as any other physio's practice code). A Reminder-only
 * physio has no other page that shows the second kind - the main dashboard's
 * own Join requests page is for full-access physios - so both are merged here,
 * each decided through whichever action owns its queue (see `decide` below).
 * Approving grants Reminder access either way - see `linkReminderJoin` in
 * `src/lib/phase1/patients.ts` and the access-stamping in
 * `src/lib/patients/physioOnboarding.ts`.
 */

import PracticeCodeRow, { type WaitingJoinRequest } from '@/components/dashboard/PracticeCodeRow';
import { PageHeader } from '@/components/dashboard/ui';
import { requireRoleAnd } from '@/lib/data/scope';
import { requireReminderPhysio } from '@/lib/physios/access';
import { getOrIssueReminderCode, listReminderJoinRequests } from '@/lib/phase1/joinCodes';
import { listPhysioJoinRequests } from '@/lib/patients/physioOnboarding';
import { qrSvg } from '@/lib/qr/svg';
import { appUrl } from '@/lib/email/resend';
import { isPublishableOrigin, previewOriginsAllowed } from '@/config/mobileApp';
import { decideReminderOrPracticeJoinAction } from '../join-actions';

export default async function Page() {
  const origin = appUrl();
  const publishable = isPublishableOrigin(origin, {
    allowPreviewHosts: previewOriginsAllowed(process.env.ALLOW_PREVIEW_ORIGIN),
  });

  // Only for a physio the admin gave Reminder.
  await requireReminderPhysio();
  const [, [code, reminderRequests, practiceRequests]] = await requireRoleAnd('physio', (uid) =>
    Promise.all([
      getOrIssueReminderCode(uid).catch((error) => {
        console.error('[reminder] could not resolve the Reminder code', error);
        return '';
      }),
      listReminderJoinRequests(uid).catch((error) => {
        console.error('[reminder] could not list join requests', error);
        return null;
      }),
      listPhysioJoinRequests(uid).catch((error) => {
        console.error('[reminder] could not list practice-code join requests', error);
        return null;
      }),
    ])
  );

  const joinUrl = code ? `${origin}/join/reminder/${code}` : '';
  // Only call it a failure when BOTH queues could not be read - either one
  // alone still has real requests worth showing.
  const failed = reminderRequests === null && practiceRequests === null;

  const requests: WaitingJoinRequest[] = [
    ...(reminderRequests ?? []).map((r) => ({
      patientUid: r.patientUid,
      patientName: r.name,
      patientEmail: r.phone,
      code: r.code,
      createdAt: r.requestedAt,
      kind: 'reminder',
      sourceLabel: 'Reminder link',
    })),
    ...(practiceRequests ?? []).map((r) => ({
      patientUid: r.patientUid,
      patientName: r.patientName,
      patientEmail: r.patientEmail,
      code: r.code,
      createdAt: r.createdAt,
      kind: 'practice',
      sourceLabel: 'App / practice code',
    })),
  ].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));

  const waiting = requests.length;

  return (
    <>
      <PageHeader
        title="Reminder join requests"
        description={
          failed
            ? 'Patients who asked to join your Reminder'
            : waiting
              ? `${waiting} patient${waiting === 1 ? ' is' : 's are'} waiting for you to accept them`
              : 'Nobody is waiting right now'
        }
      />
      <PracticeCodeRow
        code={code || undefined}
        joinUrl={joinUrl || undefined}
        qr={code ? qrSvg(joinUrl) : undefined}
        publishable={publishable}
        requests={requests}
        requestsFailed={failed}
        decide={decideReminderOrPracticeJoinAction}
        wording={{
          codeTitle: 'Your Reminder join link',
          codeHint:
            'The same code as your practice code. Patients open this link or scan the QR to ask to join Reminder, or enter the code in the Smartan app.',
          steps: [
            ['Opens your link, scans the QR, or enters the code in the app', 'Anyone with the code can ask; nobody is added automatically'],
            ['Verifies who they are', 'A phone code on the link, or signs in on the app'],
            ['You accept or decline here', 'Accepting adds them to Reminder → Patients'],
            ['You assign exercises', 'From Reminder → Patients, on the days you choose'],
          ],
        }}
      />
    </>
  );
}
