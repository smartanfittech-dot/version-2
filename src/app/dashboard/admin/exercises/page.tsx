import { ExercisesView } from '@/components/dashboard/views/programs';
import { getExercises } from '@/lib/data/dashboard';
import { requireRole } from '@/lib/data/scope';

export default async function Page() {
  await requireRole('doctor');
  return <ExercisesView role="doctor" exercises={await getExercises()} />;
}
