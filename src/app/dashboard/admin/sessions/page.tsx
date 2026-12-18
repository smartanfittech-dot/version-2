import SessionsReview from '@/components/sessions/SessionsReview';
import { requireRoleAnd } from '@/lib/data/scope';
import { listSessionRecords } from '@/lib/sessions/records';

export default async function Page() {
  // A doctor reviews every patient's sessions.
  const [, records] = await requireRoleAnd('doctor', (uid) => listSessionRecords({ role: 'doctor', uid }));
  return <SessionsReview role="doctor" records={records} />;
}
