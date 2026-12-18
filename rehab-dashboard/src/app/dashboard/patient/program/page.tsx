/**
 * Patient - "My Program".
 *
 * Today's exercises, assigned by the patient's physiotherapist for today's
 * date on the server's clock (programs are keyed by plain YYYY-MM-DD, see
 * lib/rehab/programs.ts).
 */

import { MyProgramView } from '@/components/dashboard/views/myProgram';
import { getProgram } from '@/lib/rehab/programs';
import { requireRoleAnd } from '@/lib/data/scope';

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default async function Page() {
  const date = today();
  const [user, program] = await requireRoleAnd('patient', (uid) => getProgram(uid, date));

  return (
    <MyProgramView patientName={user.name || user.email.split('@')[0]} date={date} program={program} />
  );
}
