/**
 * Dashboard layout.
 *
 * A server component, and the single place the dashboard establishes who is
 * signed in. The verified user is passed into the chrome, which publishes it
 * through CurrentUserProvider - so no client component keeps its own copy of
 * the session, and none can disagree with the server about it.
 */

import { redirect } from 'next/navigation';
import { signInExpiredUrl } from '@/shared/roles';
import DashboardChrome from '@/components/dashboard/DashboardChrome';
import { getCurrentUser } from '@/lib/auth/session';
import { listPhysioJoinRequests } from '@/lib/patients/physioOnboarding';
import { listReminderJoinRequests } from '@/lib/phase1/joinCodes';
import { getPhysioAccess } from '@/lib/physios/access';
import { canUseFull, canUseReminder } from '@/shared/physioAccess';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  // The marker stops the proxy sending a stale cookie straight back here.
  if (!user) redirect(signInExpiredUrl());

  // The sidebar's waiting count. The layout renders alongside the page, so
  // this runs in parallel with the page's own reads rather than before them;
  // a failure only hides the badge.
  // Which app(s) an admin gave this physio decides their sidebar and pages.
  const access = user.role === 'physio' ? await getPhysioAccess(user.uid) : 'full';
  /*
   * The practice-code queue (`listPhysioJoinRequests`) is read whenever the
   * physio can see it in EITHER sidebar: the main Join requests page shows it
   * on its own, and the Reminder Join requests page merges it in alongside
   * its own queue (src/app/dashboard/physio/reminder/join-requests/page.tsx)
   * - a physio with "both" apps can see the same request from either page, so
   * it must count toward both badges or one of them quietly undercounts.
   */
  const [practiceWaiting, reminderOwnWaiting] =
    user.role === 'physio'
      ? await Promise.all([
          canUseFull(access) || canUseReminder(access)
            ? listPhysioJoinRequests(user.uid).then((r) => r.length, () => 0)
            : 0,
          canUseReminder(access) ? listReminderJoinRequests(user.uid).then((r) => r.length, () => 0) : 0,
        ])
      : [0, 0];
  const waiting = canUseFull(access) ? practiceWaiting : 0;
  const reminderWaiting = canUseReminder(access) ? reminderOwnWaiting + practiceWaiting : 0;

  return (
    <DashboardChrome
      user={{
        uid: user.uid,
        email: user.email,
        role: user.role,
        name: user.name || user.email.split('@')[0],
      }}
      workspaceName={user.workspaceName}
      workspaceLogoUrl={user.workspaceLogoUrl}
      specialization={user.specialization}
      physioAccess={access}
      badges={{ 'join-requests': waiting, 'reminder-join-requests': reminderWaiting }}
    >
      {children}
    </DashboardChrome>
  );
}
