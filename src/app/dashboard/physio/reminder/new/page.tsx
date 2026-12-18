import { requireReminderPhysio } from '@/lib/physios/access';
import { AddPatientView } from '@/components/dashboard/views/addPatient';
import { reminderAddPatientAction, reminderVerifiedPatientAction } from './actions';

/** Reminder → Add patient: phone, one-time code, details - saved to Reminder only. */
export default async function Page() {
  await requireReminderPhysio();
  return (
    <AddPatientView
      defaultCountryCode={process.env.SMS_DEFAULT_COUNTRY_CODE || '+91'}
      lookup={reminderVerifiedPatientAction}
      add={reminderAddPatientAction}
      backHref="/dashboard/physio/reminder"
      backLabel="Back to Reminder patients"
      patientBase="/dashboard/physio/reminder/"
      listName="Reminder"
    />
  );
}
