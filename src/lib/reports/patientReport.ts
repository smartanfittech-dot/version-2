/**
 * Patient report data
 *
 * A pure aggregation of a patient's own records over a window (7, 14 or 30
 * days) for the downloadable PDF - the same figures the Overview tab shows,
 * just over a chosen window instead of a fixed fortnight, and shaped for a
 * document instead of a page. No Firestore read happens here: it works off
 * whatever `records`/`clips` the page already loaded.
 */

import { sessionFromRecord, type ClipFacts, type Session, type SessionRecord } from '@/lib/sessions/model';
import { painRisk, worstPain, type SessionPain } from '@/shared/painRisk';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

function localKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function shiftKey(key: string, days: number) {
  const [y, m, d] = key.split('-').map(Number);
  return localKey(new Date(y, m - 1, d + days));
}
function dayLabel(key: string) {
  const [, m, d] = key.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

export interface PatientReportDay {
  date: string;
  label: string;
  sessions: number;
  pain: number | null;
}

export interface PatientReportSessionRow {
  label: string;
  date: string;
  program: string;
  doneReps: number;
  plannedReps: number;
  exercisesDone: number;
  exercises: number;
  pain: SessionPain;
}

export interface PatientReportData {
  patientName: string;
  condition: string;
  windowDays: number;
  from: string;
  to: string;
  generatedAt: Date;
  sessionsDone: number;
  daysAssigned: number;
  adherencePct: number | null;
  doneReps: number;
  plannedReps: number;
  exercisesDone: number;
  exercises: number;
  painCount: number;
  worstPain: SessionPain;
  /** One point per calendar day in the window, oldest first - for the bar and pain charts. */
  days: PatientReportDay[];
  /** One row per recorded session in the window, newest first. */
  sessions: PatientReportSessionRow[];
  /** The same sessions as full view-models (for the per-exercise movement-analysis pages), newest first. */
  fullSessions: { label: string; session: Session }[];
}

const recordPain = (r: SessionRecord): SessionPain => worstPain(r.exercises.flatMap((e) => e.clips.map((c) => c.log)));

export function buildPatientReport(
  records: SessionRecord[],
  programDays: { date: string }[],
  clips: Map<string, ClipFacts | null>,
  patient: { name: string; condition: string },
  today: string,
  windowDays: 7 | 14 | 30
): PatientReportData {
  const from = shiftKey(today, -(windowDays - 1));
  const inRange = records.filter((r) => {
    const k = localKey(new Date(r.start));
    return k >= from && k <= today;
  });
  const sessions = inRange.map((r) => ({ record: r, s: sessionFromRecord(r, clips) }));

  const days: PatientReportDay[] = Array.from({ length: windowDays }, (_, i) => {
    const date = shiftKey(from, i);
    const onDay = inRange.filter((r) => localKey(new Date(r.start)) === date);
    const pains = onDay.map((r) => recordPain(r).score).filter((v): v is number => v != null);
    return {
      date,
      label: dayLabel(date),
      sessions: onDay.length,
      pain: pains.length ? Math.max(...pains) : null,
    };
  });

  const sum = (pick: (s: ReturnType<typeof sessionFromRecord>) => number) =>
    sessions.reduce((a, { s }) => a + pick(s), 0);
  const daysAssigned = programDays.filter((d) => d.date >= from && d.date <= today).length;

  return {
    patientName: patient.name,
    condition: patient.condition,
    windowDays,
    from,
    to: today,
    generatedAt: new Date(),
    sessionsDone: inRange.length,
    daysAssigned,
    adherencePct: daysAssigned ? Math.min(100, Math.round((inRange.length / daysAssigned) * 100)) : null,
    doneReps: sum((s) => s.executedLoad),
    plannedReps: sum((s) => s.plannedLoad),
    exercisesDone: sum((s) => s.completedEx),
    exercises: sum((s) => s.totalEx),
    painCount: inRange.reduce((a, r) => a + r.exercises.filter((e) => e.clips.some((c) => c.log?.pain)).length, 0),
    worstPain: worstPain(inRange.flatMap((r) => r.exercises.flatMap((e) => e.clips.map((c) => c.log)))),
    days,
    sessions: sessions
      .map(({ record, s }) => ({
        label: `Session ${records.length - records.indexOf(record)}`,
        date: `${dayLabel(localKey(s.start))}, ${s.start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`,
        program: record.program,
        doneReps: s.executedLoad,
        plannedReps: s.plannedLoad,
        exercisesDone: s.completedEx,
        exercises: s.totalEx,
        pain: recordPain(record),
      }))
      .sort((a, b) => b.date.localeCompare(a.date)),
    fullSessions: sessions
      .map(({ record, s }) => ({ label: `Session ${records.length - records.indexOf(record)}`, session: s }))
      .sort((a, b) => b.session.start.getTime() - a.session.start.getTime()),
  };
}

export { painRisk };
