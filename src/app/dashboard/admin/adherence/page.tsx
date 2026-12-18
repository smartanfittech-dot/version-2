import { AdherenceView } from '@/components/dashboard/views/analysis';
import { getAdherence } from '@/lib/data/dashboard';
import { requireRole } from '@/lib/data/scope';

export default async function Page() {
  await requireRole('doctor');
  return <AdherenceView role="doctor" adherence={await getAdherence()} />;
}
