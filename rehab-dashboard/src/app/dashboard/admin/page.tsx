/**
 * Doctor dashboard.
 *
 * Covers every patient this doctor has accepted, across all their
 * physiotherapists.
 */

import { OverviewView } from '@/components/dashboard/views/overview';
import { requireRoleAnd } from '@/lib/data/scope';
import { getDoctorOverview } from '@/lib/data/overview';

export default async function Page() {
  const [, overview] = await requireRoleAnd('doctor', (uid) => getDoctorOverview(uid));

  return (
    <OverviewView
      overview={overview}
      patientsHref="/dashboard/admin/patients"
    />
  );
}
