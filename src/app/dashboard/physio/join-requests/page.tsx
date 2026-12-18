/**
 * Join requests - patients who used this physiotherapist's code, and the code
 * itself, as the wireflow's Join requests screen.
 *
 * The practice code is issued here on first view rather than up front, so a
 * physiotherapist created before practice codes existed - or one the backfill
 * script missed - still sees a code instead of an empty box. The call is
 * idempotent, so this is a read in every case but the first.
 */

import JoinRequestsLive from '@/components/dashboard/JoinRequestsLive';
import { PageHeader } from '@/components/dashboard/ui';
import { requireRoleAnd } from '@/lib/data/scope';
import { getOrIssuePhysioCode } from '@/lib/patients/physioCodes';
import { listPhysioJoinRequests } from '@/lib/patients/physioOnboarding';
import { qrSvg } from '@/lib/qr/svg';
import { appUrl } from '@/lib/email/resend';
import { isPublishableOrigin, previewOriginsAllowed } from '@/config/mobileApp';
import { decideJoinAction } from '../onboarding-actions';

export default async function Page() {
  /*
   * Whether the QR and the share link may be handed out at all. `appUrl()`
   * falls back to localhost and can be a per-deploy Vercel hostname, and the
   * QR is downloadable, printable and long-lived.
   *
   * `ALLOW_PREVIEW_ORIGIN` is read here, at the only place that needs it, so a
   * deploy with no custom domain yet can still exercise these two buttons.
   * This page is dynamically rendered - the sign-in check reads cookies - so the
   * variable is read per request and a change to it takes effect on redeploy
   * without being baked into the build.
   */
  const origin = appUrl();
  const publishable = isPublishableOrigin(origin, {
    allowPreviewHosts: previewOriginsAllowed(process.env.ALLOW_PREVIEW_ORIGIN),
  });

  // Started alongside the sign-in check, not after it - see requireRoleAnd.
  const [, [code, requests]] = await requireRoleAnd('physio', (uid) => Promise.all([
    /*
     * A physio with no `physios` record has nothing to issue against, and the
     * counter can in principle drift onto a code that already exists - which
     * would mean issuing is broken for everyone. Neither is a reason to take
     * the whole page down, but both are logged: a swallowed
     * `PhysioCodeError` is a product-wide fault nobody would ever see.
     */
    getOrIssuePhysioCode(uid).catch((error) => {
      console.error('[join-requests] could not resolve the practice code', error);
      return '';
    }),
    /*
     * This query needs the composite index in firestore.indexes.json, which
     * Firestore builds asynchronously - so it fails for the whole build window
     * and forever if the deploy is skipped. `null` here means "we could not
     * look", which the card must say out loud rather than showing the "no one
     * is waiting" empty state.
     */
    listPhysioJoinRequests(uid).catch((error) => {
      console.error('[join-requests] could not list patients waiting to join', error);
      return null;
    }),
  ]));

  const joinUrl = code ? `${origin}/join/${code}` : '';
  const waiting = requests?.length ?? 0;

  return (
    <>
      <PageHeader
        title="Join requests"
        description={
          requests === null
            ? 'Patients who asked to join you with your code'
            : waiting
              ? `${waiting} patient${waiting === 1 ? ' is' : 's are'} waiting for you to accept them`
              : 'Nobody is waiting right now'
        }
      />
      <JoinRequestsLive
        code={code || undefined}
        joinUrl={joinUrl || undefined}
        qr={code ? qrSvg(joinUrl) : undefined}
        publishable={publishable}
        initialRequests={requests ?? []}
        initialRequestsFailed={requests === null}
        decide={decideJoinAction}
      />
    </>
  );
}
