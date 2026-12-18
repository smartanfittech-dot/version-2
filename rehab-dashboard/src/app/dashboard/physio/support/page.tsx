import SupportCenter from '@/components/dashboard/SupportCenter';
import { getSupportTickets } from '@/lib/data/dashboard';
import { requireRole } from '@/lib/data/scope';

export default async function Page() {
  await requireRole('doctor', 'physio');
  const tickets = await getSupportTickets();
  // The component owns the SupportTicket shape; the query layer passes the
  // documents through untouched.
  return <SupportCenter role="physio" initialTickets={tickets as never} />;
}
