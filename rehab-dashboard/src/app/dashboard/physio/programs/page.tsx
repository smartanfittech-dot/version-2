import ProgramPlanner from '@/components/dashboard/ProgramPlanner';
import { getCurrentPhysioName, getPlannerData } from '@/lib/data/dashboard';
import { getScope, requireRole } from '@/lib/data/scope';

export default async function Page() {
  const user = await requireRole('doctor', 'physio');

  const [data, currentPhysio] = await Promise.all([
    getPlannerData(await getScope()),
    getCurrentPhysioName(user.uid),
  ]);

  return (
    <ProgramPlanner
      role="physio"
      data={{ ...data, currentPhysio }}
    />
  );
}
