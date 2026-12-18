/**
 * Smartan Rehab - Dashboard overviews
 *
 * The figures on the physiotherapist and doctor home screens, built from the
 * collections that actually hold data:
 *
 *   /users            patients, written by the patient app
 *   /rehab_programs   what a physiotherapist assigned, one document per day
 *   /gym_sessions     what the patient actually did, uploaded by the app
 *
 * Assigned versus done is the distinction the whole screen rests on: a program
 * is an intention, a gym session is evidence. Adherence is one over the other.
 */

import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { isPhysioPatient } from '@/shared/physioMembership';
import { REHAB_PROGRAMS } from '@/lib/rehab/programs';
import { ASSESSMENTS } from '@/shared/collections';
import { getIntakeConditionsFor, getLatestIntakeFor } from '@/lib/assessments/patientIntake';
import { patientPhotoUrls } from '@/lib/patients/photo';
import { Timestamp } from 'firebase-admin/firestore';
import { worstPain, type SessionPain } from '@/shared/painRisk';
import { loggedSets } from '@/lib/sessions/records';
import {
  caseloadSummary,
  lastTwoDaysPain,
  type CaseloadSummary,
  type PainSession,
  type SetPainAlert,
} from '@/lib/caseload/summary';

const USERS = 'users';

/* ---------- dates ---------- */

/** YYYY-MM-DD in local time, so a day never shifts under a timezone. */
export function dayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Monday-first week containing `from`. */
function weekDays(from: Date): Date[] {
  const start = new Date(from);
  const offset = (start.getDay() + 6) % 7; // Sunday(0) -> 6
  start.setDate(start.getDate() - offset);
  start.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'object' && 'toDate' in value) {
    try {
      return (value as { toDate(): Date }).toDate();
    } catch {
      return null;
    }
  }
  return null;
}

/* ---------- shapes ---------- */

export interface Trend {
  /** Percentage change against the previous comparable window. */
  percent: number;
  direction: 'up' | 'down' | 'flat';
}

export interface StatTile {
  key: string;
  label: string;
  value: string;
  trend: Trend;
  /** Seven points, oldest first, for the sparkline. */
  series: number[];
  caption: string;
}

export interface OverviewPatient {
  uid: string;
  /** Short display code, e.g. P-001. */
  code: string;
  name: string;
  program: string;
  programDetail: string;
  status: 'On track' | 'At risk' | 'Not started';
  /** Sessions done against days assigned, over the last 14 days. */
  adherence: number;
  /** The worst pain in their newest logged session of the last 14 days, or null for none. */
  pain: OverviewPain | null;
}

/** A session's worst pain, and the day (YYYY-MM-DD) it was logged. */
export interface OverviewPain extends SessionPain {
  date: string;
}

export interface DayBar {
  label: string;
  sub: string;
  completed: number;
  scheduled: number;
}

export interface Overview {
  stats: StatTile[];
  patients: OverviewPatient[];
  week: DayBar[];
  /** The assigned days from today on - what "Upcoming sessions" counts - by patient. */
  upcomingDays: { uid: string; date: string }[];
  /** Sessions uploaded in the last 7 days - what "Sessions completed" counts - newest first. */
  completedDays: { uid: string; date: string }[];
}

/* ---------- helpers ---------- */

function trendFrom(current: number, previous: number): Trend {
  if (current === previous) return { percent: 0, direction: 'flat' };
  if (previous === 0) return { percent: 100, direction: 'up' };

  const percent = Math.round(((current - previous) / previous) * 100);
  return { percent: Math.abs(percent), direction: percent >= 0 ? 'up' : 'down' };
}

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Load the raw rows once. Patients are filtered by the caller's scope; the
 * programs are then narrowed to those patients in memory, which avoids an
 * `in` query capped at thirty ids.
 *
 * Sessions are read from each patient's own `users/{uid}/sessions` - where the
 * app records every session, and what the patient page counts. The top-level
 * `gym_sessions` collection this used to read holds only a handful of old
 * documents, which left the Today page's adherence and counts near zero while
 * the patient page showed the real figures. Each session carries `user_id`
 * (its patient) and `uploaded_at`, falling back to the time in its id when the
 * upload time is missing - the same date the patient page uses.
 */
async function load(patientFilter: (data: Record<string, unknown>) => boolean) {
  const [users, programs] = await Promise.all([
    adminDb.collection(USERS).get(),
    adminDb.collection(REHAB_PROGRAMS).get(),
  ]);

  const patients = users.docs
    .filter((d) => patientFilter(d.data()))
    .map((d) => ({ uid: d.id, ...d.data() }) as Record<string, unknown> & { uid: string });

  const mine = new Set(patients.map((p) => p.uid));

  const sessions = (
    await Promise.all(
      patients.map((p) =>
        adminDb
          .collection(USERS)
          .doc(p.uid)
          .collection('sessions')
          .get()
          .then((snap) =>
            snap.docs.map((d) => {
              const data = d.data();
              return {
                ...data,
                doc_id: d.id,
                user_id: p.uid,
                uploaded_at: data.uploaded_at ?? dateFromSessionId(String(data.session_id ?? '')),
              } as Record<string, unknown>;
            })
          )
          .catch((error) => {
            // One patient's sessions failing to load must not take the page down.
            console.error(`[overview] could not read sessions for ${p.uid}`, error);
            return [] as Record<string, unknown>[];
          })
      )
    )
  ).flat();

  return {
    patients,
    programs: programs.docs
      .map((d) => d.data())
      .filter((p) => mine.has(String(p.patient_id ?? ''))),
    sessions,
  };
}

type Loaded = Awaited<ReturnType<typeof load>>;

/** Build the six tiles, the patient table and the week's bars. */
function summarise(data: Loaded, role: 'physio' | 'doctor'): Overview {
  const today = new Date();
  const todayKey = dayKey(today);

  const sessionDay = (s: Record<string, unknown>) => {
    const at = toDate(s.uploaded_at) ?? toDate(s.updated_at);
    return at ? dayKey(at) : null;
  };

  // Sessions and programs indexed by day, for the chart and the tiles.
  const doneByDay = new Map<string, number>();
  for (const s of data.sessions) {
    const key = sessionDay(s);
    if (key) doneByDay.set(key, (doneByDay.get(key) ?? 0) + 1);
  }

  const plannedByDay = new Map<string, number>();
  for (const p of data.programs) {
    const key = String(p.program_date ?? '');
    if (key) plannedByDay.set(key, (plannedByDay.get(key) ?? 0) + 1);
  }

  const countOver = (map: Map<string, number>, from: number, to: number) => {
    let n = 0;
    for (let i = from; i <= to; i++) n += map.get(dayKey(addDays(today, -i))) ?? 0;
    return n;
  };

  const seriesOver = (map: Map<string, number>) =>
    Array.from({ length: 7 }, (_, i) => map.get(dayKey(addDays(today, i - 6))) ?? 0);

  const doneThisWeek = countOver(doneByDay, 0, 6);
  const doneLastWeek = countOver(doneByDay, 7, 13);
  const plannedThisWeek = countOver(plannedByDay, 0, 6);
  const plannedLastWeek = countOver(plannedByDay, 7, 13);

  const adherence = plannedThisWeek ? Math.round((doneThisWeek / plannedThisWeek) * 100) : 0;
  const adherenceLast = plannedLastWeek ? Math.round((doneLastWeek / plannedLastWeek) * 100) : 0;

  // Anything assigned for today or later that has not been done yet.
  const upcoming = data.programs.filter((p) => String(p.program_date ?? '') >= todayKey).length;
  const activePrograms = new Set(
    data.programs.filter((p) => String(p.program_date ?? '') >= todayKey).map((p) => String(p.patient_id))
  ).size;

  // Uploaded sessions still waiting to be looked at.
  const pendingCheckIns = data.sessions.filter((s) => {
    const key = sessionDay(s);
    return key !== null && key >= dayKey(addDays(today, -6));
  }).length;

  const patientsNow = data.patients.length;

  const stats: StatTile[] = [
    {
      key: 'patients',
      label: role === 'physio' ? 'My Patients' : 'Total Patients',
      value: String(patientsNow),
      trend: { percent: 0, direction: 'flat' },
      series: seriesOver(new Map()),
      caption: role === 'physio' ? 'Assigned to you' : 'Across your clinics',
    },
    {
      key: 'completed',
      label: 'Completed Today',
      value: String(doneByDay.get(todayKey) ?? 0),
      trend: trendFrom(doneThisWeek, doneLastWeek),
      series: seriesOver(doneByDay),
      caption: 'Sessions uploaded',
    },
    {
      key: 'upcoming',
      label: 'Upcoming Sessions',
      value: String(upcoming),
      trend: trendFrom(plannedThisWeek, plannedLastWeek),
      series: seriesOver(plannedByDay),
      caption: 'Assigned from today',
    },
    {
      key: 'adherence',
      label: 'Adherence Rate',
      value: `${adherence}%`,
      trend: trendFrom(adherence, adherenceLast),
      series: seriesOver(doneByDay),
      caption: 'Done vs assigned, 7 days',
    },
    {
      key: 'pending',
      label: 'Pending Check-ins',
      value: String(pendingCheckIns),
      trend: { percent: 0, direction: 'flat' },
      series: seriesOver(doneByDay),
      caption: 'Awaiting review',
    },
    {
      key: 'programs',
      label: 'Active Programs',
      value: String(activePrograms),
      trend: { percent: 0, direction: 'flat' },
      series: seriesOver(plannedByDay),
      caption: 'Patients with work assigned',
    },
  ];

  // --- Patient table: adherence over the last 14 days (today and the 13 before), per patient.
  const patients: OverviewPatient[] = data.patients
    .map((p, index) => {
      const assigned = data.programs.filter((x) => String(x.patient_id) === p.uid);
      const done = data.sessions.filter((s) => String(s.user_id) === p.uid);

      // Only days already due count as missed; a day later this fortnight is not yet owed.
      const recentAssigned = assigned.filter((x) => {
        const key = String(x.program_date ?? '');
        return key >= dayKey(addDays(today, -13)) && key <= todayKey;
      });
      const recentDone = done.filter((s) => {
        const key = sessionDay(s);
        return key !== null && key >= dayKey(addDays(today, -13)) && key <= todayKey;
      });

      const rate = recentAssigned.length
        ? Math.min(100, Math.round((recentDone.length / recentAssigned.length) * 100))
        : 0;

      const status: OverviewPatient['status'] =
        recentAssigned.length === 0 ? 'Not started' : rate >= 70 ? 'On track' : 'At risk';

      const condition = typeof p.condition === 'string' && p.condition ? p.condition : 'No condition set';

      return {
        uid: p.uid,
        code: `P-${String(index + 1).padStart(3, '0')}`,
        name: String(p.name ?? p.email ?? p.uid),
        program: condition,
        programDetail: recentAssigned.length
          ? `${recentAssigned.length} day${recentAssigned.length === 1 ? '' : 's'} assigned`
          : 'Nothing assigned',
        status,
        adherence: rate,
        pain: null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  // --- This week's bars.
  const week: DayBar[] = weekDays(today).map((d) => {
    const key = dayKey(d);
    return {
      label: DAY_NAMES[(d.getDay() + 6) % 7],
      sub: `${MONTHS[d.getMonth()]} ${d.getDate()}`,
      completed: doneByDay.get(key) ?? 0,
      scheduled: plannedByDay.get(key) ?? 0,
    };
  });

  const upcomingDays = data.programs
    .filter((p) => String(p.program_date ?? '') >= todayKey)
    .map((p) => ({ uid: String(p.patient_id), date: String(p.program_date) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const weekAgo = dayKey(addDays(today, -6));
  const completedDays = data.sessions
    .map((s) => ({ uid: String(s.user_id), date: sessionDay(s) }))
    .filter((s): s is { uid: string; date: string } => !!s.date && s.date >= weekAgo && s.date <= todayKey)
    .sort((a, b) => b.date.localeCompare(a.date));

  return { stats, patients, week, upcomingDays, completedDays };
}

/**
 * A patient's condition is what their intake forms record
 * (`medicalHistory.currentMedications[].condition`), joined when there are
 * several; the /users field is only the fallback.
 */
async function withIntakeConditions(data: Loaded): Promise<Loaded> {
  const conditions = await getIntakeConditionsFor(data.patients.map((p) => p.uid));
  for (const p of data.patients) {
    const found = conditions.get(p.uid);
    if (found?.length) p.condition = found.join(', ');
  }
  return data;
}

/**
 * Each patient's pain, from the newest session in the last 14 days they logged
 * anything for (`users/{uid}/sessions`, `rehab_log`). That session's worst
 * take is how they are now; an older bad day that has since settled is not.
 * One range query per patient, on a single field, so no index is needed.
 */
async function latestPain(uids: string[]): Promise<Map<string, OverviewPain>> {
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  const from = Timestamp.fromDate(addDays(since, -13));

  const rows = await Promise.all(
    uids.map(async (uid) => {
      try {
        const snap = await adminDb
          .collection('users')
          .doc(uid)
          .collection('sessions')
          .where('uploaded_at', '>=', from)
          .get();
        const newest = snap.docs
          .map((d) => ({ at: toDate(d.get('uploaded_at')), log: d.get('rehab_log') as Record<string, unknown> | undefined }))
          .filter((x): x is { at: Date; log: Record<string, unknown> } => !!x.at && !!x.log && Object.keys(x.log).length > 0)
          .sort((a, b) => b.at.getTime() - a.at.getTime())[0];
        if (!newest) return null;
        const logs = Object.values(newest.log).map((e) => {
          const entry = (e ?? {}) as { pain?: unknown; pain_score?: unknown };
          const score = entry.pain_score;
          return { pain: entry.pain === true, painScore: typeof score === 'number' && Number.isFinite(score) ? score : null };
        });
        return [uid, { ...worstPain(logs), date: dayKey(newest.at) }] as const;
      } catch (error) {
        // A patient whose sessions cannot be read shows no pain rather than failing the page.
        console.error(`[overview] could not read pain for ${uid}`, error);
        return null;
      }
    })
  );
  return new Map(rows.filter((r): r is NonNullable<typeof r> => r !== null));
}

/** Put each patient's latest pain on the overview's patient rows. */
async function withPain(overview: Overview): Promise<Overview> {
  const pain = await latestPain(overview.patients.map((p) => p.uid));
  return { ...overview, patients: overview.patients.map((p) => ({ ...p, pain: pain.get(p.uid) ?? null })) };
}

/** The doctor's equivalent, across every patient they have accepted. */
export async function getDoctorOverview(doctorUid: string): Promise<Overview> {
  const data = await load((u) => {
    const links = Array.isArray(u.doctors) ? (u.doctors as { doctor_uid?: string; status?: number }[]) : [];
    return links.some((l) => l.doctor_uid === doctorUid && l.status === 0);
  }).then(withIntakeConditions);
  return withPain(summarise(data, 'doctor'));
}

/* ---------- the physiotherapist's patient list ---------- */

/**
 * Where a patient stands, most urgent first. Derived only from assigned days
 * against uploaded sessions - there is no clinical outcome data behind it:
 *
 *   New              nothing has ever been assigned
 *   Completed        nothing left to do, and at least 70% of it was done
 *   Needs attention  under 40% of the last fortnight done, or a finished
 *                    program left mostly undone
 *   Off schedule     40-69% of the last fortnight done
 *   Not improving    on schedule, but more than 10 points below the fortnight before
 *   On track         everything else
 */
export type CaseloadStatus =
  | 'New'
  | 'Completed'
  | 'Needs attention'
  | 'Off schedule'
  | 'Not improving'
  | 'On track';

export interface CaseloadRow {
  uid: string;
  /** The same short code the Today page shows, e.g. P-001. */
  code: string;
  name: string;
  /** From the latest assessment, when one was taken. */
  age: number | null;
  /** For display: the conditions joined, or "Not assessed". */
  condition: string;
  /** Each condition on its own, for filtering - from the intake forms first. Empty when none is recorded. */
  conditions: string[];
  /** Sessions uploaded, all time. */
  sessionsDone: number;
  /** Days assigned, all time. */
  sessionsAssigned: number;
  /** Days assigned from today on. */
  upcoming: number;
  /** Last assigned day, YYYY-MM-DD, or null. */
  lastProgramDay: string | null;
  /** Share of the last 14 days' assigned work done, 0-100; null with nothing assigned in them. */
  fortnight: number | null;
  /** The same for the 14 days before that. */
  previousFortnight: number | null;
  status: CaseloadStatus;
  /** The one line the list shows: the most serious pain or adherence alert, or a calm word on adherence. */
  summary: CaseloadSummary;
  /** For the Today page, which looks back a week: the worst set scored 8 or more on their last two session days in it; null when none. */
  recentPain: SetPainAlert | null;
  /** For the Today page: sessions done and days assigned over the 7 days before today (today is still open). */
  week: { done: number; assigned: number };
  /** ISO time of the latest uploaded session. */
  lastSession: string | null;
  /** The patient's most recently touched assessment form, for the Assessment column; null if they have none yet. */
  assessment: { appointmentId: string; status: 'pending' | 'submitted' | 'completed' | 'draft' } | null;
  /** The patient's own profile photo (Storage, `user_faces/{uid}/face.jpg`); '' if they never captured one. */
  photoUrl: string;
}

/** Latest assessment's age and diagnosis per patient; empty if assessments cannot be read. */
async function assessmentFacts(physioUid: string) {
  const facts = new Map<string, { age: number | null; diagnosis: string }>();
  try {
    const snap = await adminDb.collection(ASSESSMENTS).where('createdBy', '==', physioUid).get();
    const docs = snap.docs
      .map((d) => d.data())
      .sort((a, b) => String(b.assessmentDate ?? '').localeCompare(String(a.assessmentDate ?? '')));
    for (const a of docs) {
      const uid = String(a.patientUid ?? '');
      if (!uid || facts.has(uid)) continue;
      const age = Number(a.patientInfo?.age);
      facts.set(uid, {
        age: Number.isFinite(age) && age > 0 ? age : null,
        diagnosis: String(a.medicalHistory?.diagnosisOnReferral ?? '').trim(),
      });
    }
  } catch (error) {
    console.error('[caseload] could not read assessments', error);
  }
  return facts;
}

/**
 * `20260915_143248` → that moment, read as the server's local time. Matched
 * at the end rather than anchored to the start, since the app has been seen
 * prefixing the join code ahead of the date (`SMA-REHAB-001_20260915_143248`).
 */
function dateFromSessionId(id: string): Date | null {
  const m = /(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})$/.exec(id);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  return new Date(y, mo - 1, d, h, mi, s);
}

/** A patient's sessions from `from` (YYYY-MM-DD) on, as the summary reads them: each set's logged pain. */
function painSessions(sessions: Loaded['sessions'], uid: string, from: string): PainSession[] {
  return sessions.flatMap((s) => {
    const at = toDate(s.uploaded_at);
    if (s.user_id !== uid || !at || dayKey(at) < from) return [];
    const sets = loggedSets(s).map(({ log, ...set }) => ({
      ...set,
      pain: log.pain,
      score: log.painScore,
      at: log.loggedAt ?? at.toISOString(),
    }));
    return [{ id: String(s.doc_id), day: dayKey(at), sets }];
  });
}

/** Where a patient stands on adherence; see `CaseloadStatus`. */
function caseloadStatus(assigned: number, upcoming: number, overall: number, fortnight: number | null, previous: number | null): CaseloadStatus {
  if (!assigned) return 'New';
  if (!upcoming && overall >= 70) return 'Completed';
  if (fortnight === null) return upcoming ? 'On track' : 'Needs attention';
  if (fortnight < 40) return 'Needs attention';
  if (fortnight < 70) return 'Off schedule';
  if (previous !== null && fortnight < previous - 10) return 'Not improving';
  return 'On track';
}

/** One row per patient on this physiotherapist's caseload, for the Patients page. */
export async function getPhysioCaseload(physioUid: string): Promise<CaseloadRow[]> {
  const [data, facts] = await Promise.all([
    load((u) => isPhysioPatient(u, physioUid)),
    assessmentFacts(physioUid),
  ]);
  const [recorded, intake, latestIntake] = await Promise.all([
    // The sessions `load` already read, as each patient's recorded times, newest first.
    Promise.resolve(
      new Map(
        data.patients.map((p) => [
          p.uid,
          data.sessions
            .filter((s) => s.user_id === p.uid)
            .map((s) => toDate(s.uploaded_at))
            .filter((d): d is Date => d !== null)
            .sort((a, b) => b.getTime() - a.getTime()),
        ])
      )
    ),
    getIntakeConditionsFor(data.patients.map((p) => p.uid)),
    getLatestIntakeFor(data.patients.map((p) => p.uid)),
  ]);
  const photos = await patientPhotoUrls(data.patients.map((p) => p.uid));

  const today = new Date();
  const todayKey = dayKey(today);
  const from = (daysAgo: number) => dayKey(addDays(today, -daysAgo));

  /** Days assigned and sessions done between two day keys, inclusive. */
  const counts = (assigned: string[], done: string[], start: string, end: string) => {
    const within = (k: string) => k >= start && k <= end;
    return { assigned: assigned.filter(within).length, done: done.filter(within).length };
  };
  /** Done over assigned, 0-100; null when nothing was assigned. */
  const rate = (c: { assigned: number; done: number }) =>
    c.assigned ? Math.min(100, Math.round((c.done / c.assigned) * 100)) : null;

  return data.patients
    .map((p, index): CaseloadRow => {
      const assigned = data.programs
        .filter((x) => String(x.patient_id) === p.uid)
        .map((x) => String(x.program_date ?? ''))
        .filter(Boolean)
        .sort();
      const times = recorded.get(p.uid) ?? [];
      const done = times.map(dayKey);

      const upcoming = assigned.filter((d) => d >= todayKey).length;
      const past = assigned.length - upcoming;
      const overall = past ? Math.min(100, Math.round((done.length / past) * 100)) : 0;
      const recent = counts(assigned, done, from(13), todayKey);
      const fortnight = rate(recent);
      const previousFortnight = rate(counts(assigned, done, from(27), from(14)));
      const status = caseloadStatus(assigned.length, upcoming, overall, fortnight, previousFortnight);
      const summary = caseloadSummary(
        p.uid,
        todayKey,
        { status, ...recent, upcoming, sessionsDone: done.length, sessionsAssigned: assigned.length, lastSession: done[0] ?? null },
        painSessions(data.sessions, p.uid, from(13))
      );

      const fact = facts.get(p.uid);
      // The intake forms first, then the profile, then the assessment's referral diagnosis.
      const fallback = (typeof p.condition === 'string' && p.condition.trim()) || fact?.diagnosis || '';
      const fromIntake = intake.get(p.uid) ?? [];
      const conditions = fromIntake.length ? fromIntake : fallback ? [fallback] : [];
      const condition = conditions.join(', ') || 'Not assessed';

      return {
        uid: p.uid,
        code: `P-${String(index + 1).padStart(3, '0')}`,
        name: String(p.name ?? p.email ?? p.uid),
        age: fact?.age ?? (typeof p.age === 'number' && p.age > 0 ? p.age : null),
        condition,
        conditions,
        sessionsDone: done.length,
        sessionsAssigned: assigned.length,
        upcoming,
        lastProgramDay: assigned.at(-1) ?? null,
        fortnight,
        previousFortnight,
        status,
        summary,
        recentPain: lastTwoDaysPain(p.uid, painSessions(data.sessions, p.uid, from(6)).filter((s) => s.day <= todayKey)),
        week: counts(assigned, done, from(7), from(1)),
        lastSession: times[0]?.toISOString() ?? null,
        assessment: latestIntake.get(p.uid) ?? null,
        photoUrl: photos.get(p.uid) ?? '',
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
