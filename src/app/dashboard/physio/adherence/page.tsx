import { AdherenceView } from '@/components/dashboard/views/analysis';
import { getAdherence } from '@/lib/data/dashboard';
import { getScope } from '@/lib/data/scope';

export default async function Page() {
  return <AdherenceView role="physio" adherence={await getAdherence(await getScope())} />;
}
