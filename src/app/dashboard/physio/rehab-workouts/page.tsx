import { WorkoutsView } from '@/components/dashboard/views/workouts';
import { listWorkouts } from '@/lib/rehab/workouts';
import { requireRoleAnd } from '@/lib/data/scope';

export default async function Page() {
  // The catalogue is shared, so both roles read it.
  // Physiotherapists read the catalogue; doctors author it.
  const [, workouts] = await requireRoleAnd(['doctor', 'physio'], () => listWorkouts());

  return (
    <WorkoutsView
      workouts={workouts}
    />
  );
}
