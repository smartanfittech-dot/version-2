import { redirect } from 'next/navigation';
import { ReminderReportView } from '@/components/phase1/reminderReport';
import { requireRoleAnd } from '@/lib/data/scope';
import { requireReminderPhysio } from '@/lib/physios/access';
import { adminDb } from '@/lib/firebase/admin';
import { recentPrograms } from '@/lib/phase1/programs';
import { getReminderPatient } from '@/lib/phase1/patients';
import { ALL_TIME_OF_DAY } from '@/lib/rehab/sessionTiming';

export default async function Page({ params }: { params: Promise<{ patientId: string }> }) {
  const { patientId } = await params;

  // Only for a physio the admin gave Reminder.
  await requireReminderPhysio();
  const [user, [member, patientDoc, programs]] = await requireRoleAnd('physio', (uid) =>
    Promise.all([
      getReminderPatient(uid, patientId),
      adminDb.collection('users').doc(patientId).get(),
      recentPrograms(patientId, 84),
    ])
  );

  // Reminder works only with the patients in this physio's Reminder.
  if (!member || member.uid !== patientId || !user) redirect('/dashboard/physio/reminder');
  const data = patientDoc.data() ?? {};
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const age = typeof data.age === 'number' ? data.age : Number(data.age) || null;

  // The app's own `starter_checklist.done` - a map of date -> the
  // instanceIds of exercises the patient ticked off that day. Cross-checked
  // against what was actually assigned that day (`rehab_programs`), so a
  // stray or stale id in the checklist can't inflate the count, and so the
  // names of what got done can be shown.
  const done = (data.starter_checklist as { done?: Record<string, string[]> } | undefined)?.done ?? {};

  return (
    <ReminderReportView
      patient={{ uid: patientId, name: member.name || text(data.name) || text(data.email) || 'Patient', age }}
      days={programs.map((p) => {
        const doneIds = new Set(done[p.date] ?? []);
        const completedExercises = p.exercises.filter((e) => doneIds.has(e.instanceId));
        const sessions: Partial<Record<(typeof ALL_TIME_OF_DAY)[number], { completed: number; total: number }>> = {};
        for (const slot of ALL_TIME_OF_DAY) {
          const rows = p.sessions[slot];
          if (!rows?.length) continue;
          sessions[slot] = { completed: rows.filter((e) => doneIds.has(e.instanceId)).length, total: rows.length };
        }
        return {
          date: p.date,
          completed: completedExercises.length,
          total: p.exercises.length,
          completedNames: completedExercises.map((e) => e.name),
          sessions,
        };
      })}
    />
  );
}
