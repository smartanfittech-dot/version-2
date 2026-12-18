import { requireRole } from '@/lib/data/scope';
import { AddPatientView } from '@/components/dashboard/views/addPatient';
import { addPatientAction, verifiedPatientAction } from './actions';

export default async function Page() {
  await requireRole('physio');
  return (
    <AddPatientView
      defaultCountryCode={process.env.SMS_DEFAULT_COUNTRY_CODE || '+91'}
      lookup={verifiedPatientAction}
      add={addPatientAction}
    />
  );
}
