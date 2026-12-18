import { PatientsView } from '@/components/dashboard/views/patients';
import { getPhysios } from '@/lib/data/dashboard';
import { requireRoleAnd } from '@/lib/data/scope';
import { listDoctorPatients } from '@/lib/patients/registry';
import { assignPatientAction } from './actions';

export default async function Page() {
  const [, [patients, physios]] = await requireRoleAnd('doctor', (uid) =>
    Promise.all([listDoctorPatients(uid), getPhysios()])
  );

  return (
    <PatientsView
      role="doctor"
      patients={patients}
      physios={physios}
      manage={{ assign: assignPatientAction }}
    />
  );
}
