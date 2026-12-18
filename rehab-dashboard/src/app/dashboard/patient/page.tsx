/**
 * Patient home - "Home".
 */

import Link from 'next/link';
import { PageHeader, InfoCard, CardGrid } from '@/components/dashboard/ui';
import { requireRole } from '@/lib/data/scope';

export default async function Page() {
  const user = await requireRole('patient');

  return (
    <>
      <PageHeader title={`Welcome, ${user.name || user.email.split('@')[0]}`} />
      <CardGrid>
        <InfoCard
          title="My Program"
          subtitle="See today's assigned exercises."
          footer={
            <Link href="/dashboard/patient/program" className="text-sm font-semibold text-sr-primary hover:underline">
              View today&apos;s program &rarr;
            </Link>
          }
        />
      </CardGrid>
    </>
  );
}
