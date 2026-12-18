import { redirect } from 'next/navigation';
import { AssignExercisesView } from '@/components/phase1/assignExercises';
import { requireRoleAnd } from '@/lib/data/scope';
import { requireReminderPhysio } from '@/lib/physios/access';
import { adminDb } from '@/lib/firebase/admin';
import { recentPrograms } from '@/lib/phase1/programs';
import { listTemplates } from '@/lib/phase1/templates';
import { listWorkouts } from '@/lib/phase1/workouts';
import { getReminderPatient } from '@/lib/phase1/patients';
import { patientPhotoUrl } from '@/lib/patients/photo';
import { assignExercisesAction, clearDayAction, removeExerciseAction } from './actions';

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ patientId: string }>;
  searchParams: Promise<{ template?: string }>;
}) {
  const { patientId } = await params;
  const { template } = await searchParams;

  // Only for a physio the admin gave Reminder.
  await requireReminderPhysio();
  const [user, [member, patientDoc, catalogue, templates, programs, photoUrl]] = await requireRoleAnd('physio', (uid) =>
    Promise.all([
      getReminderPatient(uid, patientId),
      // Read only, for the profile when the patient also has one in the main app.
      adminDb.collection('users').doc(patientId).get(),
      listWorkouts(),
      listTemplates(),
      recentPrograms(patientId, 120),
      patientPhotoUrl(patientId),
    ])
  );

  // Reminder works only with the patients in this physio's Reminder.
  if (!member || member.uid !== patientId || !user) redirect('/dashboard/physio/reminder');
  const data = patientDoc.data() ?? {};

  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const age = typeof data.age === 'number' ? data.age : Number(data.age) || null;

  return (
    <AssignExercisesView
      patient={{
        uid: patientId,
        name: member.name || text(data.name) || text(data.email) || 'Patient',
        email: text(data.email),
        age,
        condition: text(data.condition),
        photoUrl,
      }}
      catalogue={catalogue}
      templates={templates}
      initialTemplateId={template}
      programs={programs}
      assign={assignExercisesAction}
      clearDay={clearDayAction}
      removeExercise={removeExerciseAction}
    />
  );
}
