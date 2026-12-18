import SupportCenter from '@/components/dashboard/SupportCenter';
import { getSupportTickets } from '@/lib/data/dashboard';
import { requireRole } from '@/lib/data/scope';

export default async function Page() {
  await requireRole('doctor');
  const tickets = await getSupportTickets();
  // The component owns the SupportTicket shape; the query layer passes the
  // documents through untouched.
  return <SupportCenter role="doctor" initialTickets={tickets as never} />;
}
