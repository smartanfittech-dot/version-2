/**
 * The Patients list's summary: a short line for each thing that needs the physio.
 *
 * Pain comes first, read from the patient's own per-set log (`rehab_log`) over
 * the last 14 days, the way the patient app reads it (SessionFeel in
 * training_history.dart): a set logged without pain counts 0, a painful set its
 * score, and a painful set with no score says nothing. A line each, in order:
 *
 *   1. both of the last two 7-day weeks average above 7
 *   2. a set scored above 7 (the worst; the latest if tied)
 *   3. a session averaging above 6 (the latest)
 *
 * and last, always, the sessions line: an alert when they are not exercising,
 * otherwise calm. Each line links to its evidence.
 */

import type { CaseloadStatus } from '@/lib/data/overview';

export interface PainSet {
  /** The take's file stem, its `rehab_log` key: `17`, `17_2`. */
  stem: string;
  exerciseId: string;
  exercise: string;
  pain: boolean;
  score: number | null;
  /** ISO time it was logged, for ties. */
  at: string;
}

export interface PainSession {
  /** The session document's id, as the patient page opens it. */
  id: string;
  /** YYYY-MM-DD, local. */
  day: string;
  sets: PainSet[];
}

export interface Adherence {
  status: CaseloadStatus;
  /** Sessions done and days assigned over the last 14 days. */
  done: number;
  assigned: number;
  upcoming: number;
  /** All time, for a plan that ended undone. */
  sessionsDone: number;
  sessionsAssigned: number;
  /** YYYY-MM-DD of the latest session, or null for none. */
  lastSession: string | null;
}

export type SummaryTone = 'pain' | 'attention' | 'calm';

export interface SummaryLine {
  tone: SummaryTone;
  /** The pain figure is marked so it can stand out. */
  parts: { text: string; pain?: boolean }[];
  href: string;
}

export interface CaseloadSummary {
  /** The most serious line's tone, for the "Needs attention" tab. */
  tone: SummaryTone;
  /** Pain first, the sessions line last. */
  lines: SummaryLine[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

/** A YYYY-MM-DD key as "16 Dec". */
export function dayLabel(key: string) {
  const [, m, d] = key.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

export const patientHref = (uid: string) => `/dashboard/physio/patients/${encodeURIComponent(uid)}`;

function shiftKey(key: string, days: number) {
  const [y, m, d] = key.split('-').map(Number);
  const x = new Date(y, m - 1, d + days);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

const daysBetween = (from: string, to: string) =>
  Math.round((new Date(`${to}T00:00`).getTime() - new Date(`${from}T00:00`).getTime()) / 86_400_000);

/** What a set says about pain: 0 without pain, its score with; null when painful but unscored. */
const said = (s: PainSet) => (s.pain ? s.score : 0);

/** The mean of what the sets say, and over how many; the mean is null when none says. */
export function painAverage(sets: PainSet[]): { average: number | null; counted: number } {
  const scores = sets.map(said).filter((v): v is number => v !== null);
  return { average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null, counted: scores.length };
}

const fmt = (n: number) => String(Math.round(n * 10) / 10);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

type Alert = Omit<SummaryLine, 'tone'>;

/** Painful, scored sets, worst first and the latest first among equals. */
function scoredSets(sessions: PainSession[]) {
  return sessions
    .flatMap((session) => session.sets.map((set) => ({ session, set })))
    .filter(({ set }) => set.pain && set.score !== null)
    .sort((a, b) => b.set.score! - a.set.score! || b.set.at.localeCompare(a.set.at));
}

const setsAbove = (sessions: PainSession[], limit: number) => scoredSets(sessions).filter(({ set }) => set.score! > limit);

const setNumber = (stem: string) => Number(stem.split('_')[1] ?? 1);

function setHref(base: string, session: PainSession, set: PainSet) {
  const q = new URLSearchParams({ session: session.id, exercise: set.exerciseId, take: set.stem });
  return `${base}?${q}`;
}

function setAlert(base: string, { session, set }: { session: PainSession; set: PainSet }): Alert {
  return {
    parts: [
      { text: 'Pain ' },
      { text: `${fmt(set.score!)}/10`, pain: true },
      { text: ` · ${set.exercise}, set ${setNumber(set.stem)} · ${dayLabel(session.day)}` },
    ],
    href: setHref(base, session, set),
  };
}

function sessionAlerts(base: string, sessions: PainSession[]): Alert[] {
  return sessions
    .map((s) => ({ s, average: painAverage(s.sets).average }))
    .filter((x): x is { s: PainSession; average: number } => x.average !== null && x.average > 6)
    .sort((a, b) => b.s.day.localeCompare(a.s.day) || latestAt(b.s).localeCompare(latestAt(a.s)))
    .map(({ s, average }) => ({
      parts: [{ text: 'Session pain avg ' }, { text: `${fmt(average)}/10`, pain: true }, { text: ` · ${dayLabel(s.day)}` }],
      href: `${base}?${new URLSearchParams({ session: s.id })}`,
    }));
}

const latestAt = (s: PainSession) => s.sets.map((x) => x.at).sort().at(-1) ?? '';

/** Both 7-day weeks above 7, weighted by set; links to the worst set of the fortnight, its progress open. */
function fortnightAlert(base: string, sessions: PainSession[], today: string): Alert | null {
  const week = (from: number, to: number) =>
    painAverage(sessions.filter((s) => s.day >= shiftKey(today, -to) && s.day <= shiftKey(today, -from)).flatMap((s) => s.sets));
  const recent = week(0, 6);
  const before = week(7, 13);
  if (recent.average === null || before.average === null || recent.average <= 7 || before.average <= 7) return null;
  // An average above 7 means some set scored above it.
  const worst = setsAbove(sessions, 7)[0];
  const both = (recent.average * recent.counted + before.average * before.counted) / (recent.counted + before.counted);
  return {
    parts: [{ text: 'Pain avg ' }, { text: `${fmt(both)}/10`, pain: true }, { text: ' for 2 weeks' }],
    href: `${setHref(base, worst.session, worst.set)}&panel=progress`,
  };
}

/** A set the Today page puts first: its score, the line saying where it was, and the link to that set. */
export interface SetPainAlert {
  score: number;
  parts: SummaryLine['parts'];
  href: string;
}

/**
 * The worst set scored 8 or more on the patient's last two session days,
 * whichever days those were and however many sessions each held; null when none.
 */
export function lastTwoDaysPain(uid: string, sessions: PainSession[]): SetPainAlert | null {
  const days = [...new Set(sessions.map((s) => s.day))].sort().slice(-2);
  const worst = scoredSets(sessions.filter((s) => days.includes(s.day))).find(({ set }) => set.score! >= 8);
  return worst ? { score: worst.set.score!, ...setAlert(patientHref(uid), worst) } : null;
}

/** The adherence line: an alert when they are not exercising, otherwise calm. */
export function adherenceLine(a: Adherence, today: string): { tone: 'attention' | 'calm'; text: string } {
  const of = `${Math.min(a.done, a.assigned)} of ${plural(a.assigned, 'session')}`;
  switch (a.status) {
    case 'New':
      return { tone: 'calm', text: 'New: no plan yet' };
    case 'Completed':
      return { tone: 'calm', text: 'Plan finished' };
    case 'Off schedule':
      return { tone: 'calm', text: `Slipping: ${of}` };
    case 'Not improving':
      return { tone: 'calm', text: 'Fewer sessions than last fortnight' };
    case 'On track':
      return { tone: 'calm', text: a.assigned ? `On track: ${of}` : `On track: ${plural(a.upcoming, 'session')} ahead` };
  }
  if (!a.assigned) {
    return { tone: 'attention', text: `Plan ended: ${Math.min(a.sessionsDone, a.sessionsAssigned)} of ${plural(a.sessionsAssigned, 'session')} done` };
  }
  if (a.done) return { tone: 'attention', text: `${of} done in 2 weeks` };
  return {
    tone: 'attention',
    text: a.lastSession ? `No session in ${plural(daysBetween(a.lastSession, today), 'day')}` : 'No sessions yet',
  };
}

/** The row's summary: each pain alert once, then the sessions line. */
export function caseloadSummary(uid: string, today: string, adherence: Adherence, sessions: PainSession[]): CaseloadSummary {
  const base = patientHref(uid);
  const recent = sessions.filter((s) => s.day >= shiftKey(today, -13) && s.day <= today);
  const worstSet = setsAbove(recent, 7)[0];
  const pain = [fortnightAlert(base, recent, today), worstSet && setAlert(base, worstSet), sessionAlerts(base, recent)[0]]
    .filter((a): a is Alert => !!a)
    .map((a): SummaryLine => ({ tone: 'pain', ...a }));
  const line = adherenceLine(adherence, today);
  return {
    tone: pain.length ? 'pain' : line.tone,
    lines: [...pain, { tone: line.tone, parts: [{ text: line.text }], href: base }],
  };
}
