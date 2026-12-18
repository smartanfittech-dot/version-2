import ProgramPlanner from '@/components/dashboard/ProgramPlanner';
import { getCurrentPhysioName, getPlannerData } from '@/lib/data/dashboard';
import { requireRole } from '@/lib/data/scope';

export default async function Page() {
  const user = await requireRole('doctor');

  const [data, currentPhysio] = await Promise.all([
    getPlannerData(),
    getCurrentPhysioName(user.uid),
  ]);

  return (
    <ProgramPlanner
      role="doctor"
      data={{ ...data, currentPhysio }}
    />
  );
}
