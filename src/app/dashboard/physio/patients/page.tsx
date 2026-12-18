import { CaseloadView } from '@/components/dashboard/views/caseload';
import { getPhysioCaseload } from '@/lib/data/overview';
import { requireRoleAnd } from '@/lib/data/scope';

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; assess?: string }> }) {
  // Scoped by assignment: a physiotherapist sees only their own caseload.
  const [, rows] = await requireRoleAnd('physio', (uid) => getPhysioCaseload(uid));
  // ?q= comes from the Today page's search box, ?assess= from its Start assessment.
  const { q, assess } = await searchParams;

  return <CaseloadView rows={rows} initialQuery={q ?? ''} initialAssess={assess ?? ''} />;
}
