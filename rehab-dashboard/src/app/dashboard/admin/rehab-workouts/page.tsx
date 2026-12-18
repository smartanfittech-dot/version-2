import { WorkoutsView } from '@/components/dashboard/views/workouts';
import { listWorkouts } from '@/lib/rehab/workouts';
import { requireRoleAnd } from '@/lib/data/scope';
import {
  createWorkoutAction,
  deleteWorkoutAction,
  updateWorkoutAction,
} from '@/app/dashboard/workout-actions';

export default async function Page() {
  // The catalogue is shared, so both roles read and edit the same records.
  const [, workouts] = await requireRoleAnd(['doctor', 'physio'], () => listWorkouts());

  return (
    <WorkoutsView
      workouts={workouts}
      manage={{
        create: createWorkoutAction,
        update: updateWorkoutAction,
        remove: deleteWorkoutAction,
      }}
    />
  );
}
