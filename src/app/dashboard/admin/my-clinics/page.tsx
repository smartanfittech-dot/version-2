import { ClinicsView } from '@/components/dashboard/views/people';
import { getClinics } from '@/lib/data/dashboard';
import { requireRole } from '@/lib/data/scope';

export default async function Page() {
  await requireRole('doctor');
  return <ClinicsView role="doctor" clinics={await getClinics()} />;
}
