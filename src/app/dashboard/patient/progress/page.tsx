/**
 * Patient - "My Progress".
 *
 * Weekly ROM report: this week's peak angle per joint against last week's,
 * decoded from each clip's display.npz (see lib/rehab/weeklyProgress.ts).
 */

import { WeeklyProgressPage } from '@/components/dashboard/views/weeklyProgressPage';
import { weeklyProgress } from '@/lib/rehab/weeklyProgress';
import { exerciseProgress } from '@/lib/rehab/exerciseProgress';
import { requireRoleAnd } from '@/lib/data/scope';

export default async function Page() {
  const [user, [report, exerciseReport]] = await requireRoleAnd('patient', (uid) =>
    Promise.all([weeklyProgress(uid), exerciseProgress(uid)])
  );

  return (
    <WeeklyProgressPage
      patientName={user.name || user.email.split('@')[0]}
      initialReport={report}
      exerciseReport={exerciseReport}
      initialWeekOffset={0}
    />
  );
}
