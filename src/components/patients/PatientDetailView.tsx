/**
 * A patient's page, as the Smartan Rehab wireflow draws it: one header, then
 * Overview, Program, Sessions and Messages as tabs.
 *
 * Every figure is the patient's own record - assigned program days, uploaded
 * sessions and the reps counted in their motion clips, the latest message.
 * Nothing clinical (joint angles, pain trends) is claimed that the data does
 * not hold; where a panel has nothing behind it, it says so.
 */

'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from 'react';
import Link from 'next/link';
import type { CaseloadRow, CaseloadStatus } from '@/lib/data/overview';
import { loadSessionClips, sessionFromRecord, type ClipFacts, type SessionRecord } from '@/lib/sessions/model';
import {
  ArrowLeft,
  Calendar,
  CheckCircle,
  Dumbbell,
  Flame,
  AlertTriangle,
  Info,
  ArrowDown,
  BarChart,
  Activity,
  Target,
  ChevronRight,
  MessageSquare,
} from '@/components/icons';
import { Avatar, PageHeader, StatusPill } from '@/components/dashboard/ui';
import { NotificationBell } from '@/components/notifications';
import { PatientSessions } from './PatientSessions';
import { DownloadPatientReportButton } from '@/components/reports/DownloadPatientReportButton';
import { PAIN_RISK_TONE, painRisk, painText, worstPain, type SessionPain } from '@/shared/painRisk';
import { WeeklyProgressView } from '@/components/dashboard/views/weeklyProgress';
import type { WeeklyProgressReport } from '@/lib/rehab/weeklyProgress';
import type { ExerciseProgressReport } from '@/lib/rehab/exerciseProgress';
import type { ConditionTag, SessionOwners } from '@/lib/rehab/conditionOwners';

export interface DetailPatient {
  uid: string;
  name: string;
  email: string;
  condition: string;
  /** The patient's own profile photo, set from the mobile app; '' if none. */
  photoUrl?: string;
}

export interface DetailProgramDay {
  date: string;
  exercises: { name: string; sets: number; reps: number | null; seconds: number | null }[];
}

export interface DetailMessage {
  text: string;
  sender: string;
  at: string | null;
}

const TABS = ['Overview', 'Program', 'Sessions', 'Progress', 'Messages'] as const;
type Tab = (typeof TABS)[number];
/** The "Progress" tab is hidden for now; keep it in `TABS` so re-enabling it is a one-line change. */
const VISIBLE_TABS = TABS.filter((t) => t !== 'Progress');

const PRIMARY =
  'inline-flex items-center gap-1.5 rounded-lg bg-sr-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sr-primary-hover';
const OUTLINE =
  'inline-flex items-center gap-1.5 rounded-lg border border-sr-control bg-white px-4 py-2 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function localKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function shiftKey(key: string, days: number) {
  const [y, m, d] = key.split('-').map(Number);
  return localKey(new Date(y, m - 1, d + days));
}
const dayLabel = (key: string) => {
  const [, m, d] = key.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
};

/* The browser's date, identical on the server render (null) and the first client render. */
const noSubscribe = () => () => {};
const todayKey = () => localKey(new Date());
const noToday = () => null;

function relativeDay(at: Date, today: string | null) {
  const key = localKey(at);
  if (today === key) return 'today';
  if (today && shiftKey(today, -1) === key) return 'yesterday';
  return `${at.getDate()} ${MONTHS[at.getMonth()]}`;
}

export function PatientDetailView({
  patient,
  row,
  nextVisit,
  programDays,
  records,
  conditions,
  sessionConditions,
  initialSession,
  latestMessage,
  planner,
  progress,
  exerciseProgress,
  onShareProgress,
  onLoadProgressWeek,
  messagesHref,
  scheduleHref,
  backHref,
}: {
  patient: DetailPatient;
  /** The caseload figures, when the patient is on a physio's caseload. */
  row: CaseloadRow | null;
  nextVisit: { date: string; startTime: string } | null;
  /** Every assigned day, oldest first. */
  programDays: DetailProgramDay[];
  /** Newest first. */
  records: SessionRecord[];
  /** The patient's conditions, and which of them each session's exercises were for. */
  conditions: ConditionTag[];
  sessionConditions: SessionOwners;
  /** A session to open on arrival (from a link), the exercise and set (take stem) to show in it, and whether on its Progress tab. */
  initialSession?: { id: string; exercise: string | null; take: string | null; progress: boolean } | null;
  latestMessage: DetailMessage | null;
  /** The week planner, for the physiotherapist who can edit this program. */
  planner?: React.ReactNode;
  /** The patient's weekly ROM report; absent when it could not be loaded. */
  progress?: WeeklyProgressReport | null;
  /** The patient's per-exercise history (latest vs Day 0 / vs previous session); absent when it could not be loaded. */
  exerciseProgress?: ExerciseProgressReport | null;
  /** Sends the Progress tab's summary into the physio's message channel with this patient. */
  onShareProgress?: (text: string) => Promise<{ ok: boolean; message: string }>;
  /** Loads another week's report for the Progress tab's week switcher; absent means the tab stays on the current week. */
  onLoadProgressWeek?: (weekOffset: number) => Promise<WeeklyProgressReport | null>;
  /** Opens the Messages page with this patient's chat already selected and the reply box focused. */
  messagesHref?: string;
  scheduleHref?: string;
  /** The patient list to return to; absent (e.g. no caseload access) hides the back button. */
  backHref?: string;
}) {
  const today = useSyncExternalStore(noSubscribe, todayKey, noToday);
  const [tab, setTab] = useState<Tab>(initialSession ? 'Sessions' : 'Overview');
  const [openSession, setOpenSession] = useState<string | null>(initialSession?.id ?? null);

  const [progressReport, setProgressReport] = useState(progress ?? null);
  const [progressWeekOffset, setProgressWeekOffset] = useState(0);
  const [loadingWeek, startWeekTransition] = useTransition();
  const navigateProgressWeek = (dir: -1 | 1) => {
    if (!onLoadProgressWeek) return;
    const next = progressWeekOffset + dir;
    startWeekTransition(async () => {
      const result = await onLoadProgressWeek(next);
      if (result) {
        setProgressWeekOffset(next);
        setProgressReport(result);
      }
    });
  };

  const openInSessions = (id: string) => {
    setOpenSession(id);
    setTab('Sessions');
  };

  /*
   * The last fortnight's clips, for executed reps. Loaded once here - the
   * clip fetches are cached by the browser, so the Sessions tab reuses them.
   */
  const recent = useMemo(() => {
    if (!today) return [];
    const from = shiftKey(today, -13);
    return records.filter((r) => localKey(new Date(r.start)) >= from);
  }, [records, today]);
  const [clips, setClips] = useState<Map<string, ClipFacts | null>>(() => new Map());
  useEffect(() => {
    if (!recent.length && records.length === 0) return;
    let cancelled = false;
    // The two latest always load too, for the Recent sessions card.
    const wanted = [...new Set([...recent, ...records.slice(0, 2)])];
    loadSessionClips(wanted).then((loaded) => {
      if (!cancelled && loaded.size) setClips((prev) => new Map([...prev, ...loaded]));
    });
    return () => {
      cancelled = true;
    };
  }, [recent, records]);

  const weekly = useMemo(() => weekCompare(records, programDays, clips, today), [records, programDays, clips, today]);
  /** The newest session the patient logged anything for: how they felt last time. */
  const latestLogged = useMemo(() => records.find(hasLog) ?? null, [records]);

  const age = row?.age ? `${row.age} · ` : '';
  const upcoming = row?.upcoming ?? 0;
  const adherence = row?.fortnight;

  const idLine = [
    row?.code,
    nextVisit ? `next visit ${visitLabel(nextVisit, today)}` : 'no visit booked',
    adherence != null ? `${adherence}% adherent` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div>
      {/* Watching a session's replay needs the height, so the page's top bar steps aside. */}
      {!(tab === 'Sessions' && openSession) && (
      <PageHeader
        title={patient.name}
        description={`${age}${patient.condition}${upcoming ? ` · ${upcoming} program day${upcoming === 1 ? '' : 's'} to go` : ''}`}
        action={
          <>
            {backHref && (
              <Link href={backHref} className={OUTLINE}>
                <ArrowLeft size={15} /> Back
              </Link>
            )}
            {scheduleHref && (
              <Link href={scheduleHref} className={OUTLINE}>
                Schedule
              </Link>
            )}
            <DownloadPatientReportButton
              records={records}
              programDays={programDays}
              clips={clips}
              patient={{ name: patient.name, condition: patient.condition }}
              today={today}
              className={OUTLINE}
            />
            {/* Messaging and adjusting the program each have their own tab below, so the
                header does not repeat them - "Message" was the Messages tab's "Reply"
                button restated, and "Adjust program" the Program card's own button. */}
            {/* The chrome's bell strip is left out on this page; the bell lives here. */}
            <span className="hidden lg:inline-flex">
              <NotificationBell />
            </span>
          </>
        }
      />
      )}

      {/* Who, where they stand, and the tabs */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="scale-125">
            <Avatar name={patient.name} photoUrl={patient.photoUrl} />
          </span>
          <div className="min-w-0 pl-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="truncate text-lg font-bold text-sr-ink">{patient.name}</span>
              {row && <StatusPill status={row.status} />}
              {latestLogged && <PainPill pain={recordPain(latestLogged)} prefix="Last session" />}
            </p>
            <p className="text-[13px] text-sr-muted">{idLine}</p>
          </div>
        </div>
        <nav className="flex flex-wrap gap-1" aria-label="Patient sections">
          {VISIBLE_TABS.map((t) =>
            // "Messages" goes straight to the real chat - its own reply box,
            // not a preview of it - rather than switching to an in-page tab.
            t === 'Messages' && messagesHref ? (
              <Link
                key={t}
                href={messagesHref}
                className="rounded-lg px-3.5 py-2 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf"
              >
                {t}
              </Link>
            ) : (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
                  tab === t ? 'bg-sr-dark text-white' : 'text-sr-ink hover:bg-sr-shelf'
                }`}
              >
                {t}
              </button>
            )
          )}
        </nav>
      </div>

      {tab === 'Overview' && (
        <div className="grid gap-4">
          {row && <Insight row={row} weekly={weekly} />}

          <StatCards weekly={weekly} adherence={adherence} records={records} />

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.45fr_1fr]">
            <div className="grid gap-4">
              <WeeklyLineChart records={records} today={today} weekly={weekly} />
              <WeekTable weekly={weekly} />
              <WeekBars records={records} programDays={programDays} today={today} />
              <PainTrend records={records} />
            </div>

            <div className="grid gap-4">
              <Card>
                <span className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sr-dark text-white">
                    <Target size={14} />
                  </span>
                  <h2 className="text-[15px] font-semibold text-sr-ink">Program progress</h2>
                </span>
                <div className="mt-4 flex items-center gap-4">
                  <Donut
                    pct={adherence ?? 0}
                    size={84}
                    stroke={9}
                    icon={
                      <span className="flex flex-col items-center leading-none text-sr-ink">
                        <span className="text-[19px] font-bold">{adherence != null ? adherence : '—'}</span>
                        {adherence != null && <span className="text-[10px] font-semibold opacity-70">%</span>}
                      </span>
                    }
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-sr-ink">{patient.condition}</p>
                    <p className="text-[13px] text-sr-muted">{programLine(programDays, today)}</p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <Tile
                    icon={<CheckCircle size={14} />}
                    label="Adherence"
                    value={adherence != null ? `${adherence}%` : '—'}
                    caption="Last 14 days"
                  />
                  <Tile
                    icon={<Dumbbell size={14} />}
                    label="Reps done"
                    value={weekly.thisWeek.plannedReps ? `${pct(weekly.thisWeek.doneReps, weekly.thisWeek.plannedReps)}%` : '—'}
                    caption="This week"
                  />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {planner && (
                    <button type="button" onClick={() => setTab('Program')} className={PRIMARY}>
                      Adjust program
                    </button>
                  )}
                  <button type="button" onClick={() => setTab('Sessions')} className={OUTLINE}>
                    All sessions
                  </button>
                </div>
              </Card>

              <Card className="p-0">
                <div className="flex items-center justify-between px-4 pt-4">
                  <h2 className="text-[15px] font-semibold text-sr-ink">Recent sessions</h2>
                  <button type="button" onClick={() => setTab('Sessions')} className="flex items-center gap-0.5 text-xs font-semibold text-sr-primary hover:underline">
                    View all <ChevronRight size={13} />
                  </button>
                </div>
                {records.length === 0 ? (
                  <p className="px-4 pb-4 pt-2 text-sm text-sr-muted">No sessions recorded yet.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-sr-line">
                    {records.slice(0, 2).map((r, i) => {
                      const s = sessionFromRecord(r, clips);
                      const pain = recordPain(r);
                      return (
                        <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sr-primary-soft text-sr-primary-hover">
                            <Activity size={16} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-sr-ink">
                              Session {records.length - i} · {relativeDay(s.start, today)}
                            </p>
                            <p className="truncate text-xs text-sr-muted">
                              {s.clipsLoaded ? `${s.executedLoad} of ${s.plannedLoad} reps` : 'Counting reps…'} ·{' '}
                              {s.totalEx} exercise{s.totalEx === 1 ? '' : 's'}
                              {pain.reported ? ` · ${painText(pain).toLowerCase()} (${painRisk(pain)})` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openInSessions(r.id)}
                            className="shrink-0 rounded-full border border-sr-control bg-white px-3.5 py-1.5 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf"
                          >
                            Open
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>

              <LatestMessage message={latestMessage} today={today} replyHref={messagesHref} dark />
            </div>
          </div>
        </div>
      )}

      {tab === 'Program' &&
        (planner ?? (
          <Card>
            <p className="text-sm text-sr-muted">Only the patient&apos;s physiotherapist can change this program.</p>
          </Card>
        ))}

      {tab === 'Sessions' && <PatientSessions
          records={records}
          conditions={conditions}
          owners={sessionConditions}
          openId={openSession}
          onOpen={setOpenSession}
          openAt={openSession === initialSession?.id ? initialSession : null}
        />}

      {tab === 'Messages' && (
        <LatestMessage message={latestMessage} today={today} replyHref={messagesHref} wide />
      )}

      {tab === 'Progress' &&
        (progressReport ? (
          <WeeklyProgressView
            patientName={patient.name}
            report={progressReport}
            exerciseReport={exerciseProgress ?? undefined}
            embedded
            onNavigateWeek={onLoadProgressWeek ? navigateProgressWeek : undefined}
            navigating={loadingWeek}
            onShareWithPatient={onShareProgress}
          />
        ) : (
          <Card>
            <p className="text-sm text-sr-muted">No weekly progress yet - the patient hasn&apos;t logged a session with readable motion data.</p>
          </Card>
        ))}
    </div>
  );
}

/* ---------- figures ---------- */

/** The worst pain the patient logged in one session. */
const recordPain = (r: SessionRecord): SessionPain => worstPain(r.exercises.flatMap((e) => e.clips.map((c) => c.log)));

/** True when the patient logged anything at all for the session - only then does it say how they felt. */
const hasLog = (r: SessionRecord) => r.exercises.some((e) => e.clips.some((c) => c.log));

/** "Pain 10/10 · At risk", as a pill. */
function PainPill({ pain, prefix }: { pain: SessionPain; prefix?: string }) {
  const risk = painRisk(pain);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${PAIN_RISK_TONE[risk]}`}
      title="From the patient's own pain score: 6-10 at risk, 1-5 moderate, 0 good"
    >
      {prefix ? `${prefix} · ` : ''}
      {painText(pain)} · {risk}
    </span>
  );
}

interface WeekFigures {
  sessions: number;
  assigned: number;
  doneReps: number;
  plannedReps: number;
  exercisesDone: number;
  exercises: number;
  pain: number;
  /** The worst pain logged across the week's sessions. */
  worst: SessionPain;
  /** False while any of the week's clips are still loading. */
  loaded: boolean;
}

const pct = (a: number, b: number) => (b ? Math.min(100, Math.round((a / b) * 100)) : 0);

/** The last 7 days against the 7 before, from sessions and assigned days. */
function weekCompare(
  records: SessionRecord[],
  programDays: DetailProgramDay[],
  clips: Map<string, ClipFacts | null>,
  today: string | null
) {
  const empty: WeekFigures = { sessions: 0, assigned: 0, doneReps: 0, plannedReps: 0, exercisesDone: 0, exercises: 0, pain: 0, worst: { score: null, reported: false }, loaded: true };
  if (!today) return { thisWeek: empty, lastWeek: empty };

  const figures = (from: string, to: string): WeekFigures => {
    const inRange = records.filter((r) => {
      const k = localKey(new Date(r.start));
      return k >= from && k <= to;
    });
    const sessions = inRange.map((r) => sessionFromRecord(r, clips));
    return {
      sessions: inRange.length,
      assigned: programDays.filter((d) => d.date >= from && d.date <= to).length,
      doneReps: sessions.reduce((a, s) => a + s.executedLoad, 0),
      plannedReps: sessions.reduce((a, s) => a + s.plannedLoad, 0),
      exercisesDone: sessions.reduce((a, s) => a + s.completedEx, 0),
      exercises: sessions.reduce((a, s) => a + s.totalEx, 0),
      pain: inRange.reduce((a, r) => a + r.exercises.filter((e) => e.clips.some((c) => c.log?.pain)).length, 0),
      worst: worstPain(inRange.flatMap((r) => r.exercises.flatMap((e) => e.clips.map((c) => c.log)))),
      loaded: sessions.every((s) => s.clipsLoaded),
    };
  };

  return {
    thisWeek: figures(shiftKey(today, -6), today),
    lastWeek: figures(shiftKey(today, -13), shiftKey(today, -7)),
  };
}

type Weekly = ReturnType<typeof weekCompare>;

/** Each weekday of the current 7-day window against the same weekday the week before - a per-day split of the same totals `weekCompare` already sums. */
function weekdayCompare(records: SessionRecord[], today: string | null) {
  if (!today) return [];
  const start = shiftKey(today, -6);
  const countOn = (day: string) => records.filter((r) => localKey(new Date(r.start)) === day).length;
  return Array.from({ length: 7 }, (_, i) => {
    const day = shiftKey(start, i);
    const [y, m, d] = day.split('-').map(Number);
    return {
      label: WEEKDAYS[new Date(y, m - 1, d).getDay()].slice(0, 3),
      thisWeek: countOn(day),
      lastWeek: countOn(shiftKey(day, -7)),
    };
  });
}

/* ---------- panels ---------- */

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-sr-line bg-white p-4 ${className}`}>{children}</section>;
}

/** The dark-green banded header a few of these cards share - chrome only, never a place for a number. */
function SectionBand({ icon, title, right }: { icon: React.ReactNode; title: string; right?: React.ReactNode }) {
  return (
    <div
      className="-mx-4 -mt-4 mb-4 flex items-center justify-between gap-2 rounded-t-xl px-4 py-3"
      style={{ background: 'linear-gradient(90deg, var(--color-sr-dark), var(--color-sr-primary))' }}
    >
      <span className="flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white">{icon}</span>
        <h2 className="text-[14px] font-semibold text-white">{title}</h2>
      </span>
      {right}
    </div>
  );
}

function Tile({ icon, label, value, caption }: { icon?: React.ReactNode; label: string; value: string; caption: string }) {
  return (
    <div className="rounded-xl border border-sr-line bg-sr-shelf p-3.5">
      <p className="flex items-center gap-1.5 text-xs text-sr-muted">
        {icon && <span className="text-sr-primary">{icon}</span>}
        {label}
      </p>
      <p className="mt-1 text-[28px] font-bold leading-none text-sr-ink">{value}</p>
      <p className="mt-1.5 text-xs text-sr-muted">{caption}</p>
    </div>
  );
}

/** A circular progress ring for a 0-100 share - the same number a `Tile` would print, drawn instead of typed. */
function Donut({
  pct: value,
  size = 72,
  stroke = 8,
  color = 'var(--color-sr-primary)',
  icon,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  color?: string;
  /** Shown centered in the ring, so an empty (0%) donut still reads as something rather than a blank circle. */
  icon?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-sr-line)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (clamped / 100) * c}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {icon && (
        <span className="absolute inset-0 flex items-center justify-center text-sr-primary" style={{ color }}>
          {icon}
        </span>
      )}
    </span>
  );
}

/**
 * The four headline numbers, as icon tiles - the same figures `WeekTable` prints
 * in full, read at a glance instead. Purely a second view of `weekly`/`adherence`;
 * nothing here is computed that the table does not already show.
 */
function StatCards({
  weekly,
  adherence,
  records,
}: {
  weekly: Weekly;
  adherence: number | null | undefined;
  records: SessionRecord[];
}) {
  const a = weekly.thisWeek;
  const b = weekly.lastWeek;
  const lastAdherence = b.assigned ? pct(b.sessions, b.assigned) : null;
  const painSeries = useMemo(
    () =>
      records
        .slice(0, 5)
        .map((r) => recordPain(r).score ?? 0)
        .reverse(),
    [records]
  );

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      <StatCard
        icon={<Calendar size={18} />}
        tone="primary"
        label="Sessions"
        value={`${a.sessions} / ${a.assigned || a.sessions}`}
        caption="This week"
        trend={delta(a.sessions - b.sessions, '')}
      />
      <StatCard
        icon={<CheckCircle size={18} />}
        tone="primary"
        label="Adherence"
        value={adherence != null ? `${adherence}%` : '—'}
        caption={lastAdherence != null ? `vs ${lastAdherence}% last week` : 'Last 14 days'}
      />
      <StatCard
        icon={<Dumbbell size={18} />}
        tone="primary"
        label="Exercises completed"
        value={`${a.exercisesDone} / ${a.exercises || a.exercisesDone}`}
        caption="This week"
        trend={delta(a.exercisesDone - b.exercisesDone, '')}
      />
      <StatCard
        icon={<Flame size={18} />}
        tone={a.worst.score != null && a.worst.score >= 6 ? 'red' : 'amber'}
        label="Pain reported"
        value={a.worst.score != null ? `${a.worst.score}/10` : `${a.pain} ex.`}
        caption={a.worst.score != null ? `${a.pain} exercise${a.pain === 1 ? '' : 's'}` : 'Worst this week'}
        trend={delta(a.pain - b.pain, '', 'down')}
        spark={painSeries.length > 1 ? <MiniLine values={painSeries} /> : undefined}
      />
    </div>
  );
}

const STAT_TONE: Record<'primary' | 'red' | 'amber', string> = {
  primary: 'bg-sr-primary-soft text-sr-primary-hover',
  red: 'bg-sr-red-soft text-sr-red',
  amber: 'bg-sr-amber-soft text-sr-amber',
};

function StatCard({
  icon,
  tone,
  label,
  value,
  caption,
  trend,
  bare,
  spark,
}: {
  icon: React.ReactNode;
  tone: 'primary' | 'red' | 'amber';
  label: string;
  value: string;
  caption: string;
  trend?: React.ReactNode;
  /** The icon slot is already a full visual (the donut) - skip its own chip background. */
  bare?: boolean;
  /** A small real-data sparkline, placed opposite the value - decoration that still reads a number. */
  spark?: React.ReactNode;
}) {
  return (
    <Card className="flex items-start gap-3">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${bare ? '' : STAT_TONE[tone]}`}>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-sr-muted">{label}</p>
            <p className="mt-0.5 text-[22px] font-bold leading-none text-sr-ink">{value}</p>
          </div>
          {spark}
        </div>
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-sr-muted">
          {trend}
          {!trend && caption}
        </p>
        {trend && <p className="text-[11px] text-sr-muted">{caption}</p>}
      </div>
    </Card>
  );
}

/** A tiny line sparkline, for a trend that reads better as a slope than as bars (pain score). */
function MiniLine({ values, color = 'var(--color-sr-amber)' }: { values: number[]; color?: string }) {
  const max = Math.max(1, ...values);
  const w = 56;
  const h = 26;
  const step = w / Math.max(1, values.length - 1);
  const points = values.map((v, i) => `${i * step},${h - (v / max) * h}`).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** This week's sessions against last week's, by weekday - the same `records` `WeekBars` reads, split by day instead of summed. */
function WeeklyLineChart({ records, today, weekly }: { records: SessionRecord[]; today: string | null; weekly: Weekly }) {
  const points = useMemo(() => weekdayCompare(records, today), [records, today]);
  if (!points.length) return null;

  const width = 400;
  const height = 150;
  const padX = 20;
  const padY = 16;
  const max = Math.max(1, ...points.map((p) => Math.max(p.thisWeek, p.lastWeek)));
  const stepX = (width - padX * 2) / (points.length - 1);
  const y = (v: number) => height - padY - (v / max) * (height - padY * 2);
  const path = (key: 'thisWeek' | 'lastWeek') =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${padX + i * stepX} ${y(p[key])}`).join(' ');

  const thisN = weekly.thisWeek.sessions;
  const lastN = weekly.lastWeek.sessions;
  const changePct = lastN ? Math.round(((thisN - lastN) / lastN) * 100) : thisN ? 100 : 0;

  return (
    <Card className="overflow-hidden p-4">
      <SectionBand icon={<BarChart size={14} />} title="Weekly performance" />
      <p className="mb-1 flex items-center gap-4 text-[11px] text-sr-muted">
        <span className="inline-flex items-center gap-1.5">
          <svg width="16" height="8" aria-hidden="true">
            <line x1="0" y1="4" x2="16" y2="4" stroke="var(--color-sr-primary)" strokeWidth="2.5" />
          </svg>
          This week
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="16" height="8" aria-hidden="true">
            <line x1="0" y1="4" x2="16" y2="4" stroke="var(--color-sr-control)" strokeWidth="2" strokeDasharray="3 3" />
          </svg>
          Last week
        </span>
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Sessions this week versus last week, by day">
          <path d={path('lastWeek')} fill="none" stroke="var(--color-sr-control)" strokeWidth="2" strokeDasharray="4 4" />
          <path d={path('thisWeek')} fill="none" stroke="var(--color-sr-primary)" strokeWidth="2.5" />
          {points.map((p, i) => (
            <g key={p.label}>
              <circle cx={padX + i * stepX} cy={y(p.lastWeek)} r="3" fill="var(--color-sr-control)" />
              <circle cx={padX + i * stepX} cy={y(p.thisWeek)} r="4" fill="var(--color-sr-primary)">
                <title>{`${p.label}: ${p.thisWeek} this week, ${p.lastWeek} last week`}</title>
              </circle>
              <text x={padX + i * stepX} y={height - 2} textAnchor="middle" className="fill-sr-muted text-[9px]">
                {p.label}
              </text>
            </g>
          ))}
        </svg>
        <div className="flex flex-row gap-3 sm:w-36 sm:flex-col">
          <div className="flex-1 rounded-lg bg-sr-shelf p-3">
            <p className="text-xs text-sr-muted">This week</p>
            <p className="mt-0.5 text-xl font-bold leading-none text-sr-ink">{thisN}</p>
            <p className="text-xs text-sr-muted">Session{thisN === 1 ? '' : 's'}</p>
          </div>
          <div className="flex-1 rounded-lg bg-sr-shelf p-3">
            <p className="text-xs text-sr-muted">Last week</p>
            <p className="mt-0.5 text-xl font-bold leading-none text-sr-ink">{lastN}</p>
            <p className="text-xs text-sr-muted">Session{lastN === 1 ? '' : 's'}</p>
          </div>
          <div className="flex-1 rounded-lg bg-sr-primary-soft p-3">{delta(changePct, '%')}</div>
        </div>
      </div>
    </Card>
  );
}

const INSIGHT_TONE: Record<CaseloadStatus, string> = {
  'Needs attention': 'border-[#F5C9C5] bg-sr-red-soft text-sr-red',
  'Off schedule': 'border-[#F3D9B5] bg-sr-amber-soft text-sr-amber',
  'Not improving': 'border-[#DCCDF7] bg-sr-purple-soft text-sr-purple',
  'On track': 'border-[#BFE5CD] bg-sr-green-soft text-sr-green',
  New: 'border-[#CFE0F5] bg-sr-blue-soft text-sr-blue',
  Completed: 'border-sr-line bg-sr-grey-soft text-sr-muted',
};

const INSIGHT_ICON: Record<CaseloadStatus, React.ComponentType<{ size?: number; className?: string }>> = {
  'Needs attention': AlertTriangle,
  'Off schedule': AlertTriangle,
  'Not improving': ArrowDown,
  'On track': CheckCircle,
  New: Info,
  Completed: CheckCircle,
};

/** A faint trace behind the insight banner - decoration only, never a data series. */
function InsightTrace() {
  return (
    <svg
      className="pointer-events-none absolute inset-y-0 right-0 h-full w-40 opacity-[0.12]"
      viewBox="0 0 160 64"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d="M0 48 Q 30 20 55 34 T 110 20 T 160 8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle cx="160" cy="8" r="4" fill="currentColor" />
    </svg>
  );
}

/** One sentence on where the patient stands, from the same figures as the status. */
function Insight({ row, weekly }: { row: CaseloadRow; weekly: Weekly }) {
  const w = weekly.thisWeek;
  const done = `${w.sessions} session${w.sessions === 1 ? '' : 's'} recorded against ${w.assigned} day${w.assigned === 1 ? '' : 's'} assigned this week`;

  const [title, body] = ((): [string, string] => {
    switch (row.status) {
      case 'New':
        return ['No program yet', 'Nothing has been assigned. Adjust the program to give them their first week.'];
      case 'Completed':
        return ['Program complete', `Every assigned day is behind them, and most of it was done. Plan the next phase or discharge.`];
      case 'Needs attention':
        return row.fortnight === null
          ? ['Program ended without the work', 'The assigned days have passed with most of them undone, and nothing is planned ahead.']
          : ['Falling behind', `${row.fortnight}% of the last fortnight's assigned days were done - ${done}.`];
      case 'Off schedule':
        return ['Missing some days', `${row.fortnight}% of the last fortnight's assigned days were done - ${done}.`];
      case 'Not improving':
        return [
          'Slipping from their earlier pace',
          `${row.fortnight}% of assigned days done this fortnight, down from ${row.previousFortnight}% the fortnight before - ${done}.`,
        ];
      default:
        return ['On track', row.fortnight === null ? 'Their program starts soon.' : `${row.fortnight}% of the last fortnight's assigned days done - ${done}.`];
    }
  })();

  const Icon = INSIGHT_ICON[row.status];
  return (
    <div className={`relative flex gap-3 overflow-hidden rounded-xl border px-4 py-3.5 ${INSIGHT_TONE[row.status]}`}>
      <InsightTrace />
      <span className="relative mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/60">
        <Icon size={16} />
      </span>
      <div className="relative">
        <p className="text-sm font-semibold text-sr-ink">{title}</p>
        <p className="mt-0.5 text-sm text-sr-body">{body}</p>
      </div>
    </div>
  );
}

function WeekTable({ weekly }: { weekly: Weekly }) {
  const { thisWeek: a, lastWeek: b } = weekly;
  const loading = !a.loaded || !b.loaded;

  const rows: { measure: string; now: string; before: string; change: React.ReactNode }[] = [
    {
      measure: 'Sessions',
      now: `${a.sessions} of ${a.assigned}`,
      before: `${b.sessions} of ${b.assigned}`,
      change: delta(a.sessions - b.sessions, ''),
    },
    {
      measure: 'Adherence',
      now: a.assigned ? `${pct(a.sessions, a.assigned)}%` : '—',
      before: b.assigned ? `${pct(b.sessions, b.assigned)}%` : '—',
      change: a.assigned && b.assigned ? delta(pct(a.sessions, a.assigned) - pct(b.sessions, b.assigned), ' pts') : dash,
    },
    {
      measure: 'Exercises completed',
      now: loading ? '…' : `${a.exercisesDone} of ${a.exercises}`,
      before: loading ? '…' : `${b.exercisesDone} of ${b.exercises}`,
      change: loading ? dash : delta(a.exercisesDone - b.exercisesDone, ''),
    },
    {
      measure: 'Pain reported',
      now: `${a.pain} exercise${a.pain === 1 ? '' : 's'}${a.worst.score != null ? ` · worst ${a.worst.score}/10 (${painRisk(a.worst)})` : ''}`,
      before: `${b.pain}${b.worst.score != null ? ` · worst ${b.worst.score}/10` : ''}`,
      // Fewer exercises with pain is the improving direction, so a drop shows green.
      change: delta(a.pain - b.pain, '', 'down'),
    },
  ];

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 pt-4">
        <h2 className="text-[15px] font-semibold text-sr-ink">This week against last week</h2>
        <span className="text-xs text-sr-muted">Last 7 days vs the 7 before · captured automatically</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead className="bg-sr-shelf">
            <tr className="text-left text-xs text-sr-muted">
              <th className="px-4 py-2.5 font-semibold">Measure</th>
              <th className="px-3 py-2.5 font-semibold">This week</th>
              <th className="px-3 py-2.5 font-semibold">Last week</th>
              <th
                className="px-3 py-2.5 font-semibold"
                title="The arrow shows what actually happened: up or down from last week. The color shows whether that's good news - for Pain reported, a down arrow is green, since fewer exercises with pain is the improvement."
              >
                Change
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.measure} className="border-t border-sr-line">
                <td className="px-4 py-3 font-semibold text-sr-ink">{r.measure}</td>
                <td className="px-3 py-3 font-semibold text-sr-ink">{r.now}</td>
                <td className="px-3 py-3 text-sr-muted">{r.before}</td>
                <td className="px-3 py-3">{r.change}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const dash = <span className="text-sr-muted">—</span>;

/**
 * This week's figure minus last week's, as an arrow plus its size - never a
 * bare +/- sign, so the number always reads as what actually happened and the
 * color (not the sign) is what says whether that is good news.
 *
 * `goodDirection` is 'up' by default (more is better - sessions, adherence);
 * pass 'down' for a measure where less is the improvement (pain reported).
 */
function delta(diff: number, unit: string, goodDirection: 'up' | 'down' = 'up') {
  if (diff === 0) return <span className="font-semibold text-sr-purple">No change</span>;
  const improved = goodDirection === 'up' ? diff > 0 : diff < 0;
  const tone = improved ? 'text-sr-green' : 'text-sr-red';
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${tone}`}>
      <span aria-hidden="true">{diff > 0 ? '▲' : '▼'}</span>
      {Math.abs(diff)}
      {unit}
    </span>
  );
}

/** Sessions done per week for the last five weeks, and what this week asks for. */
function WeekBars({
  records,
  programDays,
  today,
}: {
  records: SessionRecord[];
  programDays: DetailProgramDay[];
  today: string | null;
}) {
  const weeks = useMemo(() => {
    if (!today) return [];
    return Array.from({ length: 5 }, (_, i) => {
      const end = shiftKey(today, -7 * (4 - i));
      const start = shiftKey(end, -6);
      return {
        label: i === 4 ? 'This week' : dayLabel(start),
        done: records.filter((r) => {
          const k = localKey(new Date(r.start));
          return k >= start && k <= end;
        }).length,
      };
    });
  }, [records, today]);

  const planned = today ? programDays.filter((d) => d.date >= shiftKey(today, -6) && d.date <= today).length : 0;
  const max = Math.max(1, planned, ...weeks.map((w) => w.done));

  return (
    <Card>
      <SectionBand
        icon={<BarChart size={14} />}
        title="Sessions, week by week"
        right={<span className="text-[11px] text-white/85">Captured from every session</span>}
      />
      <div className="grid grid-cols-3 items-end gap-3 sm:grid-cols-6">
        {weeks.map((w, i) => (
          <Bar key={w.label} value={w.done} max={max} label={w.label} strong={i === 4} />
        ))}
        <Bar value={planned} max={max} label="Assigned" outline />
      </div>
    </Card>
  );
}

function Bar({ value, max, label, strong, outline }: { value: number; max: number; label: string; strong?: boolean; outline?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex h-24 w-full items-end">
        <div
          className={`w-full rounded-t-lg ${
            outline ? 'border border-sr-control bg-white' : strong ? 'bg-sr-primary' : 'bg-sr-primary/35'
          }`}
          style={{ height: `${Math.max(6, (value / max) * 100)}%` }}
        />
      </div>
      <p className="text-sm font-semibold text-sr-ink">{value}</p>
      <p className="text-xs text-sr-muted">{label}</p>
    </div>
  );
}

/** Up to the last 8 sessions' worst pain, oldest first - a bar per session, straight from the patient's own log. */
function PainTrend({ records }: { records: SessionRecord[] }) {
  const sessions = useMemo(
    () =>
      records
        .slice(0, 8)
        .map((r) => ({ date: new Date(r.start), pain: recordPain(r) }))
        .reverse(),
    [records]
  );
  const anyLogged = sessions.some((s) => s.pain.reported || s.pain.score !== null);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-sr-ink">Pain trend</h2>
        <span className="text-xs text-sr-muted">Worst score the patient logged, per session</span>
      </div>
      {!anyLogged ? (
        <p className="mt-4 text-sm text-sr-muted">No pain logged yet.</p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto">
            <div
              className="grid min-w-full items-end gap-3"
              style={{ gridTemplateColumns: `repeat(${sessions.length}, minmax(44px, 1fr))` }}
            >
              {sessions.map((s, i) => (
                <PainBar key={i} pain={s.pain} label={dayLabel(localKey(s.date))} />
              ))}
            </div>
          </div>
          <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-sr-muted">
            <Swatch tone="bg-sr-red" label="At risk · 6-10" />
            <Swatch tone="bg-sr-amber" label="Moderate · 1-5 or reported" />
            <Swatch tone="bg-sr-green" label="Good · 0" />
            <Swatch tone="bg-sr-control" label="Not logged" />
          </p>
        </>
      )}
    </Card>
  );
}

function Swatch({ tone, label }: { tone: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-full ${tone}`} />
      {label}
    </span>
  );
}

function PainBar({ pain, label }: { pain: SessionPain; label: string }) {
  const logged = pain.reported || pain.score !== null;
  const risk = logged ? painRisk(pain) : null;
  const tone = risk === 'At risk' ? 'bg-sr-red' : risk === 'Moderate' ? 'bg-sr-amber' : risk === 'Good' ? 'bg-sr-green' : 'bg-sr-control';
  // A session logged without a score still reads as a real (short) bar, not nothing.
  const height = pain.score != null ? Math.max(10, (pain.score / 10) * 100) : logged ? 15 : 4;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex h-24 w-full items-end" title={logged ? `${label}: ${painText(pain)}` : `${label}: not logged`}>
        <div className={`w-full rounded-lg ${tone}`} style={{ height: `${height}%` }} />
      </div>
      <p className="text-xs font-semibold text-sr-ink">{pain.score ?? (pain.reported ? 'flag' : '–')}</p>
      <p className="text-xs text-sr-muted">{label}</p>
    </div>
  );
}

function LatestMessage({
  message,
  today,
  replyHref,
  wide,
  dark,
}: {
  message: DetailMessage | null;
  today: string | null;
  /** Always goes to the Messages page, that patient's chat already open and the reply box focused. */
  replyHref?: string;
  wide?: boolean;
  /** The Overview tab's dark-green card, to match its other banded cards; the Messages tab keeps the plain one. */
  dark?: boolean;
}) {
  const at = message?.at ? new Date(message.at) : null;

  if (dark) {
    return (
      <div className="rounded-xl p-4 text-white" style={{ background: 'linear-gradient(90deg, var(--color-sr-dark), var(--color-sr-primary))' }}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[13px] font-semibold">
              <MessageSquare size={14} /> Latest message
            </span>
            {message ? (
              <>
                <p className="mt-2 line-clamp-2 text-sm text-white/90">&ldquo;{message.text}&rdquo;</p>
                <p className="mt-1 text-[11px] text-white/60">
                  {message.sender}
                  {at ? ` · ${relativeDay(at, today)} ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-white/70">No messages yet.</p>
            )}
          </div>
          {replyHref && (
            <Link href={replyHref} className="flex shrink-0 items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25">
              {message ? 'Reply' : 'Send'} <ChevronRight size={13} />
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <Card className={wide ? 'max-w-2xl' : ''}>
      <h2 className="text-[15px] font-semibold text-sr-ink">Latest message</h2>
      {message ? (
        <>
          <p className="mt-3 line-clamp-3 text-sm text-sr-ink">&ldquo;{message.text}&rdquo;</p>
          <p className="mt-2 text-xs text-sr-muted">
            {message.sender}
            {at ? ` · ${relativeDay(at, today)} ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-sr-muted">No messages yet.</p>
      )}
      {replyHref && (
        <Link href={replyHref} className={`${PRIMARY} mt-4`}>
          {message ? 'Reply' : 'Send a message'}
        </Link>
      )}
    </Card>
  );
}

/* ---------- words ---------- */

function visitLabel(v: { date: string; startTime: string }, today: string | null) {
  if (today === v.date) return `today ${v.startTime}`;
  if (today && shiftKey(today, 1) === v.date) return `tomorrow ${v.startTime}`;
  const [y, m, d] = v.date.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const withinWeek = today && v.date <= shiftKey(today, 6);
  return `${withinWeek ? WEEKDAYS[date.getDay()] : dayLabel(v.date)} ${v.startTime}`;
}

function programLine(days: DetailProgramDay[], today: string | null) {
  if (!days.length) return 'Nothing assigned yet';
  const ahead = today ? days.filter((d) => d.date >= today) : [];
  const perDay = Math.round(days.reduce((a, d) => a + d.exercises.length, 0) / days.length);
  const parts = [
    `${days.length} day${days.length === 1 ? '' : 's'} assigned`,
    ahead.length ? `next ${dayLabel(ahead[0].date)}` : 'nothing ahead',
    `${perDay} exercise${perDay === 1 ? '' : 's'} a day`,
  ];
  return parts.join(' · ');
}
