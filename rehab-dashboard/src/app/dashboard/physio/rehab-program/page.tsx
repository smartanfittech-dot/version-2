import { RehabProgramView } from '@/components/dashboard/views/rehabProgram';
import { requireRoleAnd } from '@/lib/data/scope';
import { listPhysioPatients } from '@/lib/patients/registry';
import { listWorkouts } from '@/lib/rehab/workouts';
import { listTemplates } from '@/lib/rehab/templates';
import { assignProgramAction, loadWeekAction } from '@/app/dashboard/workout-actions';
import { patientsNeedingAssessment } from '@/lib/assessments/firstAssessment';

export default async function Page({ searchParams }: { searchParams: Promise<{ patient?: string }> }) {
  const [, [patients, catalogue, templates]] = await requireRoleAnd('physio', (uid) =>
    Promise.all([listPhysioPatients(uid), listWorkouts(), listTemplates()])
  );

  // `?patient=` preselects a patient, e.g. from their page - only one on this caseload.
  const { patient } = await searchParams;
  const initialPatientId = patients.some((p) => p.uid === patient) ? patient : undefined;
  // Newly joined patients get a program only after their first assessment.
  const needsAssessment = await patientsNeedingAssessment(patients.map((p) => p.uid));


  return (
    <RehabProgramView
      patients={patients}
      catalogue={catalogue}
      templates={templates}
      loadWeek={loadWeekAction}
      assign={assignProgramAction}
      initialPatientId={initialPatientId}
      needsAssessment={needsAssessment}
    />
  );
}
