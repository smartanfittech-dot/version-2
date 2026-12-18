/**
 * Physiotherapist home - "Today".
 *
 * The physio's own caseload, resolved from the verified session rather than
 * the role cookie, read the way the Patients page reads it. The practice code
 * and the accept/decline list live on the Join requests page; this one only
 * says who is waiting.
 */

import { TodayView } from '@/components/dashboard/views/today';
import { requireRoleAnd } from '@/lib/data/scope';
import { getPhysioCaseload } from '@/lib/data/overview';
import { listPhysioJoinRequests } from '@/lib/patients/physioOnboarding';
import { consumeFullAccessWelcome } from '@/lib/physios/access';

export default async function Page() {
  // Started alongside the sign-in check, not after it - see requireRoleAnd.
  const [, [rows, requests, welcomeFullAccess]] = await requireRoleAnd('physio', (uid) => Promise.all([
    getPhysioCaseload(uid),
    // Only feeds the banner, so a failure hides it rather than the page.
    listPhysioJoinRequests(uid).catch(() => []),
    // Only feeds the welcome banner, so a failure hides it rather than the page.
    consumeFullAccessWelcome(uid).catch(() => false),
  ]));

  return <TodayView rows={rows} waiting={requests.map((r) => r.patientName)} welcomeFullAccess={welcomeFullAccess} />;
}
