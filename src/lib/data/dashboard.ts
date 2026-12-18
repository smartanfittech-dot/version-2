/**
 * Smartan Rehab - Dashboard queries
 *
 * Reads the rehab collections from Firestore and maps them into the flat view
 * models in `src/types/dashboard.ts`.
 *
 * The whole dataset is small - tens of documents - so this loads every
 * collection once per request and joins in memory, rather than issuing a query
 * per row. `cache()` dedupes that load across all the server components
 * rendering a single page, so a page with four widgets still does one read.
 *
 * Counts the UI shows (a clinic's patient total, a physio's caseload, a
 * patient's adherence percentage) are derived here rather than stored, so they
 * cannot drift out of sync with the underlying rows.
 */

import { toAccess } from '@/shared/physioAccess';
import 'server-only';

import { cache } from 'react';
import { adminDb } from '@/lib/firebase/admin';
import { currentPhysioUid } from '@/shared/physioMembership';
import type {
  LibraryExercise,
  PlannerPatient,
  ProgramTemplate,
} from '@/components/dashboard/program-data';
import type {
  ActivityItem, AdherenceRow, Clinic, ClinicOverviewRow, DoctorSummary,
  Exercise, JoinRequest, Outcome, Patient, PatientDetail, Physio,
  PhysioSummary, Program, Referral, ScheduleItem, SessionRow, Template, Ticket,
} from '@/types/dashboard';

/** A Firestore document as we read it: its id plus its fields. */
type Doc = { id: string } & Record<string, unknown>;

/**
 * Patients are /users records written by the patient app. They are normalised
 * here into the field names the rest of this module uses, so one collection is
 * the source of truth and nothing keeps a second copy.
 */
const readPatients = cache(async (): Promise<Doc[]> => {
  const snap = await adminDb.collection('users').get();

  return snap.docs.map((doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      name: d.name ?? d.email ?? doc.id,
      email: d.email ?? '',
      condition: d.condition ?? '',
      physioId: currentPhysioUid(d),
      heightCm: d.height_cm ?? null,
      weightKg: d.weight_kg ?? null,
      clinicId: '',
      programId: null,
      lastSessionAt: d.updated_at ?? null,
      uid: doc.id,
    };
  });
});

/**
 * One whole collection. Cached per request by name, so a getter that reads
 * only the collections it needs still shares them with `loadAll()` when both
 * run on the same page.
 */
const readCollection = cache(async (name: string): Promise<Doc[]> => {
  const snap = await adminDb.collection(name).get();
  // Timestamps stay live here - the mappers below do date arithmetic on them
  // and convert to strings before anything reaches a client component.
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
});

/** Firestore Timestamps arrive as objects with toDate(); nulls are common. */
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

const HH_MM = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

/**
 * Render a timestamp the way the tables read: recent times stay precise,
 * older ones collapse to a day count.
 */
function formatWhen(value: unknown): string {
  const date = toDate(value);
  if (!date) return '—';

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const days = Math.round((startOfToday.getTime() - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000);

  if (days === 0) return `Today, ${HH_MM.format(date)}`;
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 14) return 'Last week';
  return DAY_MONTH.format(date);
}

/** Short relative form for notifications, which want "12 minutes ago". */
function formatAgo(value: unknown): string {
  const date = toDate(value);
  if (!date) return '—';

  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return formatWhen(value);
}

/**
 * Deep-convert a Firestore document into something a client component can
 * receive. Timestamps are class instances, and React refuses to serialise
 * those across the server/client boundary - they become ISO strings here.
 *
 * Only needed for the getters that hand raw documents through; the mapped view
 * models are already plain.
 */
function toPlain<T>(value: unknown): T {
  if (value === null || typeof value !== 'object') return value as T;

  const date = toDate(value);
  if (date) return date.toISOString() as T;

  if (Array.isArray(value)) return value.map((v) => toPlain(v)) as T;

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    // Bookkeeping from the seed script; of no interest to the UI.
    if (k === 'seededAt') continue;
    out[k] = toPlain(v);
  }
  return out as T;
}

const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback = 0) => (typeof v === 'number' ? v : fallback);

/** Adherence percentage per patient, derived from their completion record. */
function adherenceByPatient(adherence: Doc[]): Map<string, number> {
  const pct = new Map<string, number>();
  for (const row of adherence) {
    const assigned = num(row.assigned);
    const completed = num(row.completed);
    pct.set(str(row.patientId), assigned > 0 ? Math.round((completed / assigned) * 100) : 0);
  }
  return pct;
}

/**
 * Load every collection once and index it. Cached per request, so the many
 * components on a page share a single set of reads.
 */
const loadAll = cache(async () => {
  const [
    clinics, physios, patients, programs, templates, exercises,
    sessions, adherence, outcomes, referrals, tickets, joinRequests,
  ] = await Promise.all([
    readCollection('clinics'), readCollection('physios'), readPatients(),
    readCollection('programs'), readCollection('templates'), readCollection('exercises'),
    readCollection('sessions'), readCollection('adherence'), readCollection('outcomes'),
    readCollection('referrals'), readCollection('tickets'), readCollection('joinRequests'),
  ]);

  const byId = (rows: Doc[]) => new Map(rows.map((r) => [r.id, r]));
  const adherencePct = adherenceByPatient(adherence);

  return {
    clinics, physios, patients, programs, templates, exercises,
    sessions, adherence, outcomes, referrals, tickets, joinRequests,
    clinicsById: byId(clinics),
    physiosById: byId(physios),
    patientsById: byId(patients),
    programsById: byId(programs),
    adherencePct,
  };
});

type Data = Awaited<ReturnType<typeof loadAll>>;

const mean = (values: number[]) =>
  values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0;

const patientName = (d: Data, id: unknown) => str(d.patientsById.get(str(id))?.name, 'Unknown');
const physioName = (d: Data, id: unknown) => str(d.physiosById.get(str(id))?.physio_name, 'Unassigned');
const clinicName = (d: Data, id: unknown) => str(d.clinicsById.get(str(id))?.name, '—');
const programName = (d: Data, id: unknown) => str(d.programsById.get(str(id))?.name, 'No program');

/**
 * Scope: a doctor sees everything, a physiotherapist only their own caseload.
 * Pass the physio's record id to narrow; omit it for the full view.
 */
export interface Scope {
  physioId?: string;
}

const inScope = (row: Doc, scope?: Scope) => !scope?.physioId || str(row.physioId) === scope.physioId;

export const getClinics = cache(async (): Promise<Clinic[]> => {
  const d = await loadAll();
  return d.clinics.map((c) => {
    const patients = d.patients.filter((p) => str(p.clinicId) === c.id);
    return {
      id: c.id,
      name: str(c.name),
      city: str(c.city),
      patients: patients.length,
      physios: d.physios.filter((p) => str(p.clinicId) === c.id).length,
      adherence: mean(patients.map((p) => d.adherencePct.get(p.id) ?? 0)),
      status: str(c.status, 'Active'),
    };
  });
});

/** A physio's caseload and their patients' recent sessions/referrals, same shape as `getRecentActivity`. */
function physioActivity(d: Data, caseload: Doc[], physioId: string, limit = 5): ActivityItem[] {
  const caseloadIds = new Set(caseload.map((p) => p.id));
  const items: { at: number; item: ActivityItem }[] = [];

  for (const s of d.sessions) {
    if (str(s.status) !== 'Completed' || !caseloadIds.has(str(s.patientId))) continue;
    const at = toDate(s.scheduledAt);
    if (!at) continue;
    items.push({
      at: at.getTime(),
      item: {
        type: 'session',
        message: `${patientName(d, s.patientId)} completed a ${programName(d, s.programId)} session`,
        time: formatAgo(s.scheduledAt),
      },
    });
  }

  for (const r of d.referrals) {
    if (str(r.physioId) !== physioId) continue;
    const at = toDate(r.raisedAt);
    if (!at) continue;
    items.push({
      at: at.getTime(),
      item: {
        type: 'referral',
        message:
          str(r.status) === 'Accepted'
            ? `Referral for ${str(r.patientName)} accepted`
            : `New referral raised for ${str(r.patientName)}`,
        time: formatAgo(r.raisedAt),
      },
    });
  }

  return items.sort((a, b) => b.at - a.at).slice(0, limit).map((i) => i.item);
}

export const getPhysios = cache(async (): Promise<Physio[]> => {
  const d = await loadAll();
  const adherencePct = d.adherencePct;

  return d.physios.map((ph) => {
    const caseload = d.patients.filter((p) => str(p.physioId) === ph.id);
    return {
      id: ph.id,
      name: str(ph.physio_name),
      email: str(ph.physio_email),
      clinic: str(ph.physio_clinic),
      // A hand-entered caseload wins; otherwise show the real number of
      // patients assigned to them, which cannot fall out of date.
      caseload: typeof ph.physio_caseload === 'number' ? ph.physio_caseload : caseload.length,
      manualCaseload: typeof ph.physio_caseload === 'number' ? ph.physio_caseload : null,
      adherence: mean(caseload.map((p) => adherencePct.get(p.id) ?? 0)),
      specialization: str(ph.physio_specialization),
      status: str(ph.status, 'Active'),
      access: toAccess(ph.app_access),
      patients: caseload
        .map((p) => ({ id: p.id, name: str(p.name, 'Unnamed patient') }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      recentActivity: physioActivity(d, caseload, ph.id),
    };
  });
});

export const getPatients = cache(async (scope?: Scope): Promise<Patient[]> => {
  const d = await loadAll();
  return d.patients
    .filter((p) => inScope(p, scope))
    .map((p) => ({
      id: p.id,
      name: str(p.name),
      condition: str(p.condition, 'Not assessed'),
      physio: physioName(d, p.physioId),
      physioId: str(p.physioId) || null,
      program: programName(d, p.programId),
      adherence: d.adherencePct.get(p.id) ?? 0,
      status: str(p.status, 'On track'),
      lastSession: formatWhen(p.lastSessionAt),
      phone: str(p.phone),
      email: str(p.email),
      joined: Boolean(p.uid),
    }));
});

export const getPrograms = cache(async (scope?: Scope): Promise<Program[]> => {
  const d = await loadAll();
  const visible = new Set(d.patients.filter((p) => inScope(p, scope)).map((p) => p.id));
  return d.programs
    .filter((pr) => !scope?.physioId || visible.has(str(pr.patientId)))
    .map((pr) => ({
      id: pr.id,
      name: str(pr.name),
      patient: patientName(d, pr.patientId),
      phase: str(pr.phase),
      weeks: num(pr.weeks),
      progress: num(pr.progress),
      status: str(pr.status, 'Active'),
    }));
});

export const getTemplates = cache(async (): Promise<Template[]> => {
  const d = await loadAll();
  return d.templates.map((t) => ({
    id: t.id,
    name: str(t.name),
    focus: str(t.focus),
    exercises: num(t.exerciseCount),
    weeks: num(t.weeks),
    status: str(t.status, 'Draft'),
  }));
});

export const getExercises = cache(async (): Promise<Exercise[]> => {
  const d = await loadAll();
  return d.exercises.map((e) => ({
    id: e.id,
    image: str(e.image),
    name: str(e.name),
    bodyPart: str(e.bodyPart),
    difficulty: str(e.difficulty),
    equipment: str(e.equipment),
    status: str(e.status, 'Draft'),
  }));
});

/**
 * Recent sessions, newest first. Defaults to the last week because the table
 * is a working view, not an archive - a month of history sits behind it.
 */
export const getSessions = cache(async (scope?: Scope, days = 7): Promise<SessionRow[]> => {
  const d = await loadAll();
  const visible = new Set(d.patients.filter((p) => inScope(p, scope)).map((p) => p.id));
  const cutoff = Date.now() - days * 86_400_000;

  return d.sessions
    .filter((s) => !scope?.physioId || visible.has(str(s.patientId)))
    .filter((s) => (toDate(s.scheduledAt)?.getTime() ?? 0) >= cutoff)
    .sort((a, b) => (toDate(b.scheduledAt)?.getTime() ?? 0) - (toDate(a.scheduledAt)?.getTime() ?? 0))
    .map((s) => {
      const minutes = num(s.durationMin);
      return {
        id: s.id,
        patient: patientName(d, s.patientId),
        program: programName(d, s.programId),
        date: formatWhen(s.scheduledAt),
        // A scheduled or missed session has no duration to report.
        duration: minutes > 0 ? `${minutes} min` : '—',
        formScore: num(s.formScore),
        status: str(s.status, 'Scheduled'),
      };
    });
});

export const getAdherence = cache(async (scope?: Scope): Promise<AdherenceRow[]> => {
  const [patients, adherence] = await Promise.all([readPatients(), readCollection('adherence')]);
  const visible = new Set(patients.filter((p) => inScope(p, scope)).map((p) => p.id));
  const patientsById = new Map(patients.map((p) => [p.id, p]));

  return adherence
    .filter((a) => !scope?.physioId || visible.has(str(a.patientId)))
    .map((a) => ({
      id: a.id,
      patient: str(patientsById.get(str(a.patientId))?.name, 'Unknown'),
      assigned: num(a.assigned),
      completed: num(a.completed),
      missed: num(a.missed),
      streak: num(a.streak),
      status: str(a.status, 'On track'),
    }));
});

export const getOutcomes = cache(async (scope?: Scope): Promise<Outcome[]> => {
  const d = await loadAll();
  const visible = new Set(d.patients.filter((p) => inScope(p, scope)).map((p) => p.id));

  return d.outcomes
    .filter((o) => !scope?.physioId || visible.has(str(o.patientId)))
    .map((o) => ({
      id: o.id,
      patient: patientName(d, o.patientId),
      measure: str(o.measure),
      baseline: str(o.baseline),
      latest: str(o.latest),
      change: str(o.change),
      status: str(o.status, 'On track'),
    }));
});

export const getReferrals = cache(async (): Promise<Referral[]> => {
  const d = await loadAll();
  return d.referrals
    .sort((a, b) => (toDate(b.raisedAt)?.getTime() ?? 0) - (toDate(a.raisedAt)?.getTime() ?? 0))
    .map((r) => ({
      id: r.id,
      patient: str(r.patientName),
      condition: str(r.condition),
      referredTo: r.physioId ? physioName(d, r.physioId) : 'Unassigned',
      raised: formatWhen(r.raisedAt),
      status: str(r.status, 'Pending'),
    }));
});

export const getTickets = cache(async (): Promise<Ticket[]> => {
  const d = await loadAll();
  return d.tickets
    .sort((a, b) => (toDate(b.updatedAt)?.getTime() ?? 0) - (toDate(a.updatedAt)?.getTime() ?? 0))
    .map((t) => ({
      id: t.id,
      subject: str(t.subject),
      raisedBy: physioName(d, t.physioId),
      priority: str(t.priority, 'Low'),
      updated: formatAgo(t.updatedAt),
      status: str(t.status, 'Open'),
    }));
});

export const getJoinRequests = cache(async (): Promise<JoinRequest[]> => {
  const d = await loadAll();
  return d.joinRequests
    .sort((a, b) => (toDate(b.requestedAt)?.getTime() ?? 0) - (toDate(a.requestedAt)?.getTime() ?? 0))
    .map((j) => ({
      id: j.id,
      name: str(j.name),
      kind: str(j.kind) === 'physio' ? 'physio' : 'patient',
      detail: str(j.detail),
      clinic: clinicName(d, j.clinicId),
      referredBy: typeof j.referredBy === 'string' ? j.referredBy : undefined,
      requested: formatAgo(j.requestedAt),
    }));
});

/** Analytics for the patient drawer. Null when the patient has none yet. */
export const getPatientDetail = cache(async (patientId: string): Promise<PatientDetail | null> => {
  const doc = await adminDb.collection('patientAnalytics').doc(patientId).get();
  return doc.exists ? toPlain<PatientDetail>(doc.data()) : null;
});

/**
 * Analytics for a set of patients, keyed by patient id.
 *
 * The drawer is opened client-side for whichever row is clicked, so the page
 * hands it every visible patient's analytics up front rather than paying a
 * round trip per open. Patients with no analytics are simply absent from the
 * map, and the drawer renders nothing for them.
 */
export const getPatientDetailsFor = cache(
  async (patientIds: string[]): Promise<Record<string, PatientDetail>> => {
    if (!patientIds.length) return {};

    const docs = await adminDb.getAll(
      ...patientIds.map((id) => adminDb.collection('patientAnalytics').doc(id))
    );

    const out: Record<string, PatientDetail> = {};
    for (const doc of docs) {
      if (doc.exists) out[doc.id] = toPlain<PatientDetail>(doc.data());
    }
    return out;
  }
);

/**
 * Map a signed-in physiotherapist to their physio record, for scoping.
 *
 * The record is keyed by uid, so the id IS the uid - this only confirms the
 * record exists, so an account without one scopes to nothing rather than
 * quietly seeing everybody.
 */
export const getPhysioIdForUid = cache(async (uid: string): Promise<string | null> => {
  const doc = await adminDb.collection('physios').doc(uid).get();
  return doc.exists ? doc.id : null;
});

/* ---------- Aggregates for the dashboard home pages ---------- */

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

/**
 * Sessions per day for the last `days` days, oldest first.
 *
 * The array lines up with `buildDayLabels(days)` in the widgets module, so the
 * chart's x-axis and its series always describe the same window.
 */
export const getSessionCountsByDay = cache(
  async (days: number, scope?: Scope): Promise<number[]> => {
    const d = await loadAll();
    const visible = new Set(d.patients.filter((p) => inScope(p, scope)).map((p) => p.id));

    const counts = new Array<number>(days).fill(0);
    const today = startOfDay(new Date()).getTime();

    for (const session of d.sessions) {
      if (scope?.physioId && !visible.has(str(session.patientId))) continue;
      const at = toDate(session.scheduledAt);
      if (!at) continue;

      const daysAgo = Math.round((today - startOfDay(at).getTime()) / 86_400_000);
      // Index 0 is the oldest day in the window, matching the labels.
      const index = days - 1 - daysAgo;
      if (index >= 0 && index < days) counts[index] += 1;
    }

    return counts;
  }
);


/** Per-clinic table on the doctor dashboard. */
export const getClinicOverview = cache(async (): Promise<ClinicOverviewRow[]> => {
  const d = await loadAll();
  const clinics = await getClinics();
  const today = startOfDay(new Date()).getTime();

  const clinicOfPatient = new Map(d.patients.map((p) => [p.id, str(p.clinicId)]));
  const todayByClinic = new Map<string, number>();

  for (const session of d.sessions) {
    const at = toDate(session.scheduledAt);
    if (!at || startOfDay(at).getTime() !== today) continue;
    const clinicId = clinicOfPatient.get(str(session.patientId));
    if (clinicId) todayByClinic.set(clinicId, (todayByClinic.get(clinicId) ?? 0) + 1);
  }

  return clinics.map((c) => ({
    clinicId: c.id,
    name: c.name,
    patients: c.patients,
    physios: c.physios,
    sessions: todayByClinic.get(c.id) ?? 0,
    adherence: c.adherence,
  }));
});


/**
 * Recent activity feed, assembled from the newest referrals, completed
 * sessions and clinics whose adherence has slipped.
 */
export const getRecentActivity = cache(async (limit = 4): Promise<ActivityItem[]> => {
  const d = await loadAll();
  const items: { at: number; item: ActivityItem }[] = [];

  for (const r of d.referrals) {
    const at = toDate(r.raisedAt);
    if (!at) continue;
    const who = r.physioId ? physioName(d, r.physioId) : 'the clinic';
    items.push({
      at: at.getTime(),
      item: {
        type: 'referral',
        message:
          str(r.status) === 'Accepted'
            ? `Referral for ${str(r.patientName)} accepted by ${who}`
            : `New referral raised for ${str(r.patientName)}`,
        time: formatAgo(r.raisedAt),
      },
    });
  }

  for (const s of d.sessions) {
    if (str(s.status) !== 'Completed') continue;
    const at = toDate(s.scheduledAt);
    if (!at) continue;
    items.push({
      at: at.getTime(),
      item: {
        type: 'session',
        message: `${patientName(d, s.patientId)} completed a ${programName(d, s.programId)} session`,
        time: formatAgo(s.scheduledAt),
      },
    });
  }

  for (const c of await getClinics()) {
    if (c.adherence >= 75 || c.patients === 0) continue;
    items.push({
      // Not a timestamped event, so it sorts just behind today's activity.
      at: Date.now() - 3 * 3_600_000,
      item: {
        type: 'adherence',
        message: `${c.name} adherence dropped below 75%`,
        time: 'Today',
      },
    });
  }

  return items.sort((a, b) => b.at - a.at).slice(0, limit).map((i) => i.item);
});


export const getDoctorSummary = cache(async (): Promise<DoctorSummary> => {
  const d = await loadAll();
  const clinics = await getClinicOverview();

  const patients = clinics.reduce((a, c) => a + c.patients, 0);
  // True overall adherence weights by patient count rather than averaging rates.
  const adherent = clinics.reduce((a, c) => a + Math.round((c.adherence / 100) * c.patients), 0);

  return {
    clinics: clinics.length,
    patients,
    physios: clinics.reduce((a, c) => a + c.physios, 0),
    sessionsToday: clinics.reduce((a, c) => a + c.sessions, 0),
    pendingReferrals: d.referrals.filter((r) => str(r.status) === 'Pending').length,
    adherence: patients ? Math.round((adherent / patients) * 100) : 0,
  };
});



const SCHEDULE_STATUS: Record<string, ScheduleItem['status']> = {
  Completed: 'completed',
  'In progress': 'in_progress',
};

export const getPhysioSummary = cache(async (scope?: Scope): Promise<PhysioSummary> => {
  const d = await loadAll();
  const patients = await getPatients(scope);
  const visible = new Set(patients.map((p) => p.id));
  const today = startOfDay(new Date()).getTime();

  const todaysSessions = d.sessions.filter((s) => {
    if (!visible.has(str(s.patientId))) return false;
    const at = toDate(s.scheduledAt);
    return !!at && startOfDay(at).getTime() === today;
  });

  const schedule: ScheduleItem[] = todaysSessions
    .sort((a, b) => (toDate(a.scheduledAt)?.getTime() ?? 0) - (toDate(b.scheduledAt)?.getTime() ?? 0))
    .map((s) => ({
      time: HH_MM.format(toDate(s.scheduledAt) as Date),
      patient: patientName(d, s.patientId),
      program: programName(d, s.programId),
      status: SCHEDULE_STATUS[str(s.status)] ?? 'pending',
    }));

  return {
    patients: patients.length,
    completedToday: schedule.filter((s) => s.status === 'completed').length,
    upcomingToday: schedule.filter((s) => s.status !== 'completed').length,
    adherence: mean(patients.map((p) => p.adherence)),
    // Sessions finished but not yet reviewed by the physiotherapist.
    pendingCheckIns: todaysSessions.filter((s) => str(s.status) === 'Completed').length,
    schedule,
  };
});

/**
 * Patient context for the session review screens, keyed by patient id.
 *
 * `src/lib/sessions/model.ts` builds sessions from the motion-capture
 * manifest, which knows only ids; this supplies the names and assignments.
 */
export const getSessionRoster = cache(
  async (scope?: Scope): Promise<Record<string, {
    name: string; condition: string; physio: string; program: string; clinic: string;
  }>> => {
    const d = await loadAll();

    const out: Record<string, {
      name: string; condition: string; physio: string; program: string; clinic: string;
    }> = {};

    for (const p of d.patients) {
      if (!inScope(p, scope)) continue;
      out[p.id] = {
        name: str(p.name, 'Patient'),
        condition: str(p.condition),
        physio: physioName(d, p.physioId),
        program: programName(d, p.programId),
        clinic: clinicName(d, p.clinicId),
      };
    }

    return out;
  }
);

/**
 * Profile shown on the settings page, for whoever is signed in.
 *
 * A physiotherapist's details come from their linked /physios record. A doctor
 * has no such record yet, so their name and email fall back to the account
 * itself and the registration fields come back empty rather than invented.
 */
export const getSettingsProfile = cache(
  async (uid: string, email: string, role: string) => {
    if (role === 'physio') {
      // Keyed by uid, like /doctors - one document, not the whole dataset.
      const physio = await adminDb.collection('physios').doc(uid).get();
      if (physio.exists) {
        const clinicId = str(physio.get('clinicId'));
        const clinic = clinicId ? await adminDb.collection('clinics').doc(clinicId).get() : null;
        return {
          name: str(physio.get('physio_name')) || email,
          email: str(physio.get('physio_email')) || email,
          licenceNumber: str(physio.get('licenceNumber')),
          clinic: str(clinic?.get('name'), '—'),
          // The sidebar's brand name/logo - a separate pair from the clinic
          // field above, which is about where the physio practises, not how
          // their own workspace is branded. See src/lib/auth/session.ts.
          organizationName: str(physio.get('physio_clinic')).toUpperCase(),
          logoUrl: str(physio.get('logo_url')),
          // Same field the admin's invite form and physiotherapist directory
          // already use (src/lib/physios/invite.ts).
          specialization: str(physio.get('physio_specialization')),
        };
      }
    }

    if (role === 'doctor') {
      const profile = await getDoctorProfile(uid);
      return {
        name: profile?.name || email,
        email: profile?.email || email,
        // The registry's own id, shown so a record can be cross-referenced
        // against the system that owns this collection.
        licenceNumber: profile?.docId ?? '',
        clinic: profile?.hospitalId ? `Hospital ${profile.hospitalId}` : '',
        organizationName: '',
        logoUrl: '',
        specialization: '',
      };
    }

    return {
      name: email,
      email,
      licenceNumber: '',
      clinic: '',
      organizationName: '',
      logoUrl: '',
      specialization: '',
    };
  }
);

/**
 * Support tickets, newest first.
 *
 * Returned untyped-but-shaped: the SupportTicket interface (with its chat
 * history) lives with the component that owns it, and this layer only needs to
 * hand the documents across unchanged.
 */
export const getSupportTickets = cache(async (): Promise<Record<string, unknown>[]> => {
  const snap = await adminDb.collection('supportTickets').orderBy('createdAt', 'desc').get();
  return snap.docs.map((d) => toPlain<Record<string, unknown>>({ id: d.id, ...d.data() }));
});

/* ---------- Program planner + templates ---------- */

/**
 * Everything the program planner and template screens need.
 *
 * The exercise library and template documents are handed through unchanged -
 * their shapes (`LibraryExercise`, `ProgramTemplate`) belong to
 * `src/components/dashboard/program-data.ts`, which owns that editor. This
 * layer only resolves the roster and strips Firestore types.
 */
export const getPlannerData = cache(async (scope?: Scope) => {
  // Everything in one round: the planner needs no collection's result to ask
  // for another.
  const [clinics, physios, allPatients, libSnap, tplSnap] = await Promise.all([
    readCollection('clinics'),
    readCollection('physios'),
    readPatients(),
    adminDb.collection('exerciseLibrary').get(),
    adminDb.collection('programTemplates').orderBy('createdAt', 'desc').get(),
  ]);
  const physiosById = new Map(physios.map((p) => [p.id, p]));

  const patients = allPatients
    .filter((p) => inScope(p, scope))
    .map((p) => ({
      id: p.id,
      name: str(p.name),
      email: str(p.email),
      clinicId: str(p.clinicId),
      condition: str(p.condition, 'Not assessed'),
      // Patients imported from the app's own /users have no assessed level yet.
      level: str(p.level, 'BEGINNER'),
      physio: str(physiosById.get(str(p.physioId))?.physio_name, 'Unassigned'),
    })) as PlannerPatient[];

  return {
    exerciseLibrary: libSnap.docs.map((doc) => toPlain<LibraryExercise>(doc.data())),
    templates: tplSnap.docs.map((doc) => toPlain<ProgramTemplate>(doc.data())),
    clinics: clinics.map((c) => ({ id: c.id, name: str(c.name) })),
    patients,
  };
});

/**
 * The signed-in physiotherapist's display name, used to filter the planner to
 * their own patients. Empty for a doctor, who sees everyone.
 */
export const getCurrentPhysioName = cache(async (uid: string): Promise<string> => {
  const physio = await adminDb.collection('physios').doc(uid).get();
  return physio.exists ? str(physio.get('physio_name')) : '';
});

/* ---------- Doctor profile ---------- */

export interface DoctorProfile {
  /** The registry's own id for this doctor, e.g. "SD2". */
  docId: string;
  name: string;
  hospitalId: string;
  email: string;
}

/**
 * The signed-in doctor's record, or null when they have none yet.
 *
 * Keyed by Auth uid, matching how /users and /gym_sessions already identify
 * people in this project - so no join field is needed.
 *
 * Returning null rather than throwing is deliberate: a doctor account without
 * a record can still use the dashboard, they just have no clinical profile.
 * The collection is a profile source, not a gate on signing in.
 */
export const getDoctorProfile = cache(async (uid: string): Promise<DoctorProfile | null> => {
  const doc = await adminDb.collection('doctors').doc(uid).get();
  if (!doc.exists) return null;

  const d = doc.data() ?? {};

  // These ids are written by hand and by the registry, so they arrive as
  // strings or numbers depending on the source. Normalise to string.
  const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));

  return {
    docId: text(d.docID),
    name: str(d.doctor_name),
    hospitalId: text(d.hospitalID),
    email: str(d.email),
  };
});
