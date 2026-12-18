/**
 * Smartan Rehab - Dashboard view models
 *
 * The shapes the dashboard renders. They are deliberately flat and
 * presentation-ready: names resolved, dates already formatted, percentages
 * computed. `src/lib/data/dashboard.ts` builds them from Firestore documents,
 * which are normalised and store ids rather than names.
 */

export interface Clinic {
  id: string;
  name: string;
  city: string;
  /** Derived: how many patients belong to this clinic. */
  patients: number;
  /** Derived: how many physiotherapists belong to this clinic. */
  physios: number;
  /** Derived: mean adherence across this clinic's patients. */
  adherence: number;
  status: string;
}

export interface Physio {
  id: string;
  name: string;
  email: string;
  /** Resolved clinic name, not the id. */
  clinic: string;
  /** What to display: the hand-entered figure, else the real assigned count. */
  caseload: number;
  /**
   * The hand-entered figure only, or null when none was set. The edit form
   * prefills from this so a derived count is never frozen into a manual one
   * just because someone opened the form and saved.
   */
  manualCaseload: number | null;
  /** Derived: mean adherence across their caseload. */
  adherence: number;
  specialization: string;
  status: string;
  /** Which app(s) the admin gave them. */
  access: import('@/shared/physioAccess').PhysioAccess;
  /** Their caseload, by name - for the admin roster's expanded row. */
  patients: { id: string; name: string }[];
  /** Their patients' most recent sessions and referrals, newest first. */
  recentActivity: ActivityItem[];
}

export interface Patient {
  id: string;
  name: string;
  condition: string;
  /** Resolved physiotherapist name, for display. */
  physio: string;
  /** The assigned physiotherapist's uid, or null. Drives the edit form. */
  physioId: string | null;
  /** Resolved program name. */
  program: string;
  /** Derived from the patient's adherence record. */
  adherence: number;
  status: string;
  /** Human-readable, e.g. "Today, 09:00" or "2 days ago". */
  lastSession: string;
  /** E.164, empty for patients imported without one. */
  phone: string;
  email: string;
  /** True once the patient has redeemed their invitation and signed in. */
  joined: boolean;
}

export interface Referral {
  id: string;
  patient: string;
  condition: string;
  referredTo: string;
  raised: string;
  status: string;
}

export interface Exercise {
  id: string;
  image: string;
  name: string;
  bodyPart: string;
  difficulty: string;
  equipment: string;
  status: string;
}

export interface Program {
  id: string;
  name: string;
  patient: string;
  phase: string;
  weeks: number;
  progress: number;
  status: string;
}

export interface Template {
  id: string;
  name: string;
  focus: string;
  exercises: number;
  weeks: number;
  status: string;
}

export interface SessionRow {
  id: string;
  patient: string;
  program: string;
  date: string;
  duration: string;
  formScore: number;
  status: string;
}

export interface AdherenceRow {
  id: string;
  patient: string;
  assigned: number;
  completed: number;
  missed: number;
  streak: number;
  status: string;
}

export interface Outcome {
  id: string;
  patient: string;
  measure: string;
  baseline: string;
  latest: string;
  change: string;
  status: string;
}

export interface Ticket {
  id: string;
  subject: string;
  raisedBy: string;
  priority: string;
  updated: string;
  status: string;
}

export interface JoinRequest {
  id: string;
  name: string;
  /** What they are asking to join as. */
  kind: 'patient' | 'physio';
  /** Condition for a patient, specialization for a physiotherapist. */
  detail: string;
  clinic: string;
  /** Who referred them, when there is one. */
  referredBy?: string;
  requested: string;
}

export interface PatientDetail {
  clinic: string;
  doctor: string;
  physio: string;
  /** Readiness + qualitative flags shown as chips under the name. */
  flags: { label: string; tone: 'risk' | 'good' | 'warn' }[];
  progress: { label: string; value: string; dir: 'up' | 'down' | 'flat' }[];
  formTrend: number[];
  repQuality: number[];
  variance: string;
  volume: { label: string; value: number }[];
  focus: { label: string; pct: number }[];
  /** Range-of-motion gains vs baseline. */
  rom: { label: string; pct: number }[];
}

/* ---------- Aggregates for the dashboard home pages ---------- */

export interface ClinicOverviewRow {
  clinicId: string;
  name: string;
  patients: number;
  physios: number;
  /** Sessions scheduled for today at this clinic. */
  sessions: number;
  adherence: number;
}

export interface ActivityItem {
  type: 'referral' | 'session' | 'adherence';
  message: string;
  time: string;
}

export interface DoctorSummary {
  clinics: number;
  patients: number;
  physios: number;
  sessionsToday: number;
  pendingReferrals: number;
  adherence: number;
}

export interface ScheduleItem {
  time: string;
  patient: string;
  program: string;
  status: 'completed' | 'in_progress' | 'pending';
}

export interface PhysioSummary {
  patients: number;
  completedToday: number;
  upcomingToday: number;
  adherence: number;
  pendingCheckIns: number;
  schedule: ScheduleItem[];
}
