/**
 * Reminder → Patients — the rehab phase 1 tools, kept apart from the rest of
 * the dashboard. Its exercise library, templates and assigned programs live
 * in the separate phase1_* collections (see src/lib/phase1), so nothing here
 * changes what the mobile app or the other pages read. Who is in Reminder,
 * though, is just the `access` field on each patient's `physios[]` entry on
 * their `users` document - the same record the main caseload reads.
 *
 * Lists every patient in this physio's Reminder: those who joined with the
 * Reminder code or were added by phone, plus the physio's whole main
 * caseload, granted Reminder access on each visit so no explicit "add from
 * caseload" step is needed. For a physio with both apps, the reverse is also
 * kept true here: any Reminder-only patient is granted full access too, so
 * they land on the main caseload as well.
 */

import { requireRoleAnd } from '@/lib/data/scope';
import { requireReminderPhysio, getPhysioAccess } from '@/lib/physios/access';
import { canUseFull } from '@/shared/physioAccess';
import { getPhysioCaseload } from '@/lib/data/overview';
import { REHAB_PROGRAMS as PHASE1_PROGRAMS } from '@/lib/phase1/programs';
import { addReminderPatients, listReminderPatients, promoteReminderPatientsToFull } from '@/lib/phase1/patients';
import { listTemplates } from '@/lib/phase1/templates';
import { adminDb } from '@/lib/firebase/admin';
import { patientPhotoUrls } from '@/lib/patients/photo';
import { USERS } from '@/shared/collections';
import { ReminderPatientsView, type ReminderPatientRow } from '@/components/phase1/reminderPatients';

export default async function Page({ searchParams }: { searchParams: Promise<{ template?: string }> }) {
  // From Templates → Assign to a patient: the template to start the chosen patient with.
  const { template } = await searchParams;
  // Only for a physio the admin gave Reminder.
  await requireReminderPhysio();
  const [user, access] = await requireRoleAnd('physio', (uid) => getPhysioAccess(uid));

  // For a physio with both apps: every Reminder-only patient also gets full
  // access, landing them on the main caseload too (the reverse of the sync
  // below runs the other way).
  if (canUseFull(access)) await promoteReminderPatientsToFull(user.uid);

  const [caseload, initialMembers] = await Promise.all([getPhysioCaseload(user.uid), listReminderPatients(user.uid)]);

  // Bring the whole caseload into Reminder - every caseload patient gets
  // full access to Reminder without an explicit "add from caseload" step.
  const inReminderAlready = new Set(initialMembers.map((m) => m.uid));
  const toSync = caseload.map((r) => r.uid).filter((uid) => !inReminderAlready.has(uid));
  const members = toSync.length
    ? await addReminderPatients(user.uid, toSync).then(() => listReminderPatients(user.uid))
    : initialMembers;

  // Every phase 1 day this physio has assigned, across all patients - date
  // and exercise count, to know how many days are assigned and how many are
  // fully completed per patient (not just today's).
  const programs = await adminDb
    .collection(PHASE1_PROGRAMS)
    .where('physio_id', '==', user.uid)
    .select('patient_id', 'program_date', 'exercise_ids', 'exercises')
    .get();
  const assignedDaysByPatient = new Map<string, { date: string; count: number }[]>();
  for (const d of programs.docs) {
    const patientId = String(d.get('patient_id') ?? '');
    const date = String(d.get('program_date') ?? '');
    if (!patientId || !date) continue;
    const count =
      (d.get('exercise_ids') as unknown[] | undefined)?.length ??
      (d.get('exercises') as unknown[] | undefined)?.length ??
      0;
    const list = assignedDaysByPatient.get(patientId) ?? [];
    list.push({ date, count });
    assignedDaysByPatient.set(patientId, list);
  }

  // Completion comes from the app's own `starter_checklist.done` on each
  // patient's user doc - a map of date -> the instanceIds ticked off that
  // day - compared against how many exercises were actually assigned that
  // day. A day only counts as completed once every exercise assigned for it
  // is ticked off; "Completed" only shows once every assigned day is.
  const checklistDocs = members.length
    ? await adminDb.getAll(...members.map((m) => adminDb.collection(USERS).doc(m.uid)))
    : [];
  const progress = new Map<
    string,
    { totalDays: number; completedDays: number; status: ReminderPatientRow['status'] }
  >(
    members.map((m, i) => {
      const assignedDays = assignedDaysByPatient.get(m.uid) ?? [];
      const done = (checklistDocs[i]?.get('starter_checklist') as { done?: Record<string, string[]> } | undefined)?.done ?? {};
      const completedDays = assignedDays.filter((d) => d.count > 0 && (done[d.date]?.length ?? 0) >= d.count).length;
      const totalDays = assignedDays.length;
      const status: ReminderPatientRow['status'] =
        totalDays === 0 ? 'not_started' : completedDays === totalDays ? 'done' : 'started';
      return [m.uid, { totalDays, completedDays, status }];
    })
  );

  const onCaseload = new Map(caseload.map((r) => [r.uid, r]));
  const photos = await patientPhotoUrls(members.map((m) => m.uid));

  // Everyone in Reminder - the whole caseload, plus anyone joined with the
  // Reminder code or added by phone.
  const patients: ReminderPatientRow[] = members.map((m) => {
    const c = onCaseload.get(m.uid);
    const p = progress.get(m.uid) ?? { totalDays: 0, completedDays: 0, status: 'not_started' as const };
    return {
      uid: m.uid,
      name: m.name || c?.name || 'Unnamed patient',
      code:
        m.source === 'caseload'
          ? (c?.code ?? 'From caseload')
          : `${m.source === 'phone' ? 'Added by phone' : 'Joined with Reminder code'}${m.phone ? ` · ${m.phone}` : ''}`,
      age: c?.age ?? null,
      photoUrl: photos.get(m.uid) ?? '',
      days: p.totalDays,
      completedDays: p.completedDays,
      status: p.status,
    };
  });

  const chosenTemplate = template ? (await listTemplates()).find((t) => t.id === template) : undefined;

  return (
    <ReminderPatientsView
      template={chosenTemplate ? { id: chosenTemplate.id, name: chosenTemplate.name } : undefined}
      patients={patients}
    />
  );
}
