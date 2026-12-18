import SessionsReview from '@/components/sessions/SessionsReview';
import { requireRoleAnd } from '@/lib/data/scope';
import { listSessionRecords } from '@/lib/sessions/records';

export default async function Page() {
  // Loaded as a physio alongside the sign-in check. A doctor may visit this
  // route too; their verified role then decides, and the physio-scoped list is
  // discarded unseen in favour of every patient's sessions.
  const [user, asPhysio] = await requireRoleAnd(['doctor', 'physio'], (uid) =>
    listSessionRecords({ role: 'physio', uid })
  );
  const records = user.role === 'physio' ? asPhysio : await listSessionRecords(user);

  return <SessionsReview role={user.role} records={records} />;
}
