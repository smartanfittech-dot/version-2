import { WorkoutsView } from '@/components/phase1/workouts';
import { listWorkouts } from '@/lib/phase1/workouts';
import { requireRoleAnd } from '@/lib/data/scope';
import { requireReminderEditor } from '@/lib/physios/access';
import {
  createWorkoutAction,
  deleteWorkoutAction,
  previewExerciseIdAction,
  updateWorkoutAction,
  uploadExerciseImageAction,
  uploadExerciseVideoAction,
} from '@/app/dashboard/physio/reminder/library-actions';

export default async function Page() {
  // The catalogue is shared; physiotherapists and admins both author it.
  // Only for a physio the admin gave Reminder.
  await requireReminderEditor();
  const [, workouts] = await requireRoleAnd(['doctor', 'physio'], () => listWorkouts());

  return (
    <WorkoutsView
      workouts={workouts}
      manage={{
        create: createWorkoutAction,
        update: updateWorkoutAction,
        remove: deleteWorkoutAction,
        upload: uploadExerciseImageAction,
        uploadVideo: uploadExerciseVideoAction,
        previewId: previewExerciseIdAction,
      }}
    />
  );
}
