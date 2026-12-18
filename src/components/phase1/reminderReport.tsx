/**
 * Reminder → one patient's completion report. The app's own checklist tells
 * us how many of a day's exercises the patient actually ticked off, not just
 * whether the day got marked done - so a day can be partially completed
 * ("5 of 10 done, 5 more to go"), not only done/not-done.
 */

'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  Timer,
} from '@/components/icons';
import { Avatar, StatusPill } from '@/components/dashboard/ui';
import { Panel } from '@/components/dashboard/widgets';
import { ALL_TIME_OF_DAY, type SessionTimeOfDay } from '@/lib/rehab/sessionTiming';

export interface ReminderReportDay {
  /** YYYY-MM-DD. */
  date: string;
  /** How many of that day's exercises the patient has ticked off. */
  completed: number;
  /** How many were assigned that day; 0 means nothing was assigned. */
  total: number;
  /** Names of the exercises ticked off that day, for display under the row. */
  completedNames: string[];
  /** The same day/total, split by session - only slots that had something assigned. */
  sessions?: Partial<Record<SessionTimeOfDay, { completed: number; total: number }>>;
}

const SLOT_LABEL: Record<SessionTimeOfDay, string> = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' };

/** Local YYYY-MM-DD parse - never `new Date(string)`, which reads UTC. */
function parseDay(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function mondayOf(key: string) {
  const d = parseDay(key);
  const dow = d.getDay();
  d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1));
  return dayKey(d);
}

function prettyDay(key: string) {
  return parseDay(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

function weekLabel(mondayKey: string) {
  const start = parseDay(mondayKey);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return `${start.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${end.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

/** "This week" / "Last week" where that reads naturally, else the date range. */
function weekRowLabel(mondayKey: string, today: string) {
  const thisWeek = mondayOf(today);
  if (mondayKey === thisWeek) return 'This week';
  const lastWeekStart = parseDay(thisWeek);
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);
  if (mondayKey === dayKey(lastWeekStart)) return 'Last week';
  return weekLabel(mondayKey);
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'long' }));

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function addMonths(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

function monthLabel(d: Date) {
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

type DayState = 'completed' | 'missed' | 'today' | 'upcoming';

/**
 * Today is never "missed" - the patient still has the rest of the day. Only
 * a day that has actually finished (strictly before today) and was not
 * fully completed counts against them. A day after today is simply
 * upcoming. A day with nothing assigned has no state at all.
 */
function dayState(date: string, completed: number, total: number, today: string): DayState | undefined {
  if (total <= 0) return undefined;
  if (completed >= total) return 'completed';
  if (date === today) return 'today';
  if (date > today) return 'upcoming';
  return 'missed';
}

const STATE_BG: Record<DayState, string> = {
  completed: 'bg-sr-green',
  missed: 'bg-sr-amber',
  today: 'bg-sr-primary',
  upcoming: 'bg-sr-control',
};

/** Which of a day's sessions had anything assigned, in time order, done or not. */
function daySegments(day: ReminderReportDay | undefined): { slot: SessionTimeOfDay; done: boolean }[] {
  if (!day?.sessions) return [];
  return ALL_TIME_OF_DAY.filter((slot) => (day.sessions?.[slot]?.total ?? 0) > 0).map((slot) => ({
    slot,
    done: (day.sessions![slot]!.completed) >= day.sessions![slot]!.total,
  }));
}

/**
 * A day split across more than one session (e.g. morning done, evening not)
 * reads better as a split cell - one wedge per session, green if that
 * session is done, amber if not - than as a single blended colour. A day not
 * due yet shows nothing has happened either way, so it stays the plain
 * "upcoming" grey instead.
 */
function splitBackground(segments: { slot: SessionTimeOfDay; done: boolean }[]): string | undefined {
  if (segments.length < 2) return undefined;
  const color = (done: boolean) => (done ? 'var(--color-sr-green, #1D8A4A)' : 'var(--color-sr-amber, #B8660B)');
  if (segments.length === 2) {
    return `linear-gradient(135deg, ${color(segments[0].done)} 50%, ${color(segments[1].done)} 50%)`;
  }
  const step = 360 / segments.length;
  const stops = segments.map((s, i) => `${color(s.done)} ${i * step}deg ${(i + 1) * step}deg`);
  return `conic-gradient(${stops.join(', ')})`;
}

/** The tooltip text for a split cell: one fraction per session, in order. */
function segmentsLabel(day: ReminderReportDay, segments: { slot: SessionTimeOfDay; done: boolean }[]): string {
  return segments
    .map((s) => `${SLOT_LABEL[s.slot]} ${day.sessions![s.slot]!.completed}/${day.sessions![s.slot]!.total}`)
    .join(' · ');
}

/** What a day's fraction is called, by state. */
function stateLabel(state: DayState | undefined, completed: number, total: number): string {
  if (!state) return 'Nothing assigned';
  if (state === 'completed') return 'Completed';
  if (state === 'upcoming') return 'Upcoming';
  if (state === 'today') return completed > 0 ? `${completed}/${total} so far` : 'Not started yet';
  return `${completed}/${total} - not completed`;
}

/**
 * The day-by-day box grid's colour, by how much of that day actually got
 * done - not by date. A day not yet due has nothing to show off, so it stays
 * neutral rather than reading as a failure.
 */
type BoxTone = 'done' | 'partial' | 'none' | 'neutral';

function boxTone(state: DayState | undefined, completed: number, total: number): BoxTone {
  if (!state || state === 'upcoming') return 'neutral';
  if (total > 0 && completed >= total) return 'done';
  if (completed > 0) return 'partial';
  return 'none';
}

const BOX_STYLE: Record<BoxTone, string> = {
  done: 'border-sr-green bg-sr-green text-white',
  partial: 'border-sr-amber bg-sr-amber text-white',
  none: 'border-sr-red bg-sr-red text-white',
  neutral: 'border-sr-control bg-sr-shelf text-sr-muted',
};

const BOX_LABEL: Record<BoxTone, string> = {
  done: 'Completed',
  partial: 'Partially completed',
  none: 'No exercise completed',
  neutral: 'Upcoming',
};

export function ReminderReportView({
  patient,
  days: rawDays,
}: {
  patient: { uid: string; name: string; age?: number | null };
  days: ReminderReportDay[];
}) {
  // Computed on the client, in the physio's own local day - a server-computed
  // "today" could be a day off near midnight for whoever is looking at this.
  const today = useMemo(() => dayKey(new Date()), []);

  // Weekly completion heatmap, or the day-by-day boxes - not both at once.
  const [view, setView] = useState<'grid' | 'list'>('grid');

  // Which heatmap cell's completed exercises are shown below the calendar.
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Which day-by-day rows are expanded to show their completed exercises.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpanded = (date: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });

  // Which month the weekly-completion calendar is showing - defaults to the
  // current month, but a physio can step back (or jump via the picker) to
  // review any earlier month.
  const todayDate = useMemo(() => new Date(), []);
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(todayDate));
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const canGoToNextMonth =
    viewMonth.getFullYear() < todayDate.getFullYear() ||
    (viewMonth.getFullYear() === todayDate.getFullYear() && viewMonth.getMonth() < todayDate.getMonth());

  const days = useMemo(
    () =>
      [...rawDays]
        .filter((d) => d.total > 0)
        .map((d) => ({ ...d, state: dayState(d.date, d.completed, d.total, today) }))
        // Ascending - oldest first, so the day-by-day list reads chronologically.
        .sort((a, b) => (a.date < b.date ? -1 : 1)),
    [rawDays, today]
  );

  const totalCompletedDays = days.filter((d) => d.state === 'completed').length;
  const totalMissedDays = days.filter((d) => d.state === 'missed').length;
  const totalUpcomingDays = days.filter((d) => d.state === 'upcoming' || d.state === 'today').length;
  // Overall performance against everything ever assigned to this patient -
  // not just the days that have already come due - so the headline number
  // reflects their whole program, not only the portion that's finished.
  const totalAssignedDays = days.length;
  const overallPct = totalAssignedDays ? Math.round((totalCompletedDays / totalAssignedDays) * 100) : 0;

  const todayEntry = days.find((d) => d.date === today);
  // Any day still due or in progress means the program is ongoing.
  const isActive = days.some((d) => d.state === 'today' || d.state === 'upcoming');

  // Every Monday-start week that touches the selected month - so the
  // calendar reads like a normal month view, not just "however many weeks
  // happen to have data".
  const monthWeeks = useMemo(() => {
    const first = viewMonth;
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const firstMonday = mondayOf(dayKey(first));
    const lastMonday = mondayOf(dayKey(last));
    const result: string[] = [];
    for (let cur = parseDay(firstMonday); dayKey(cur) <= lastMonday; cur.setDate(cur.getDate() + 7)) {
      result.push(dayKey(cur));
    }
    return result;
  }, [viewMonth]);

  // A grid: one row per week, one column per weekday - the pattern of missed
  // days jumps out without reading every date. Days outside the assigned
  // range just render as "nothing assigned" cells.
  const heatmap = useMemo(() => {
    return monthWeeks.map((week) => {
      const start = parseDay(week);
      return Array.from({ length: 7 }, (_, i) => {
        const date = dayKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
        return { date, day: days.find((d) => d.date === date) };
      });
    });
  }, [monthWeeks, days]);

  const ring = { size: 84, stroke: 9 };
  const radius = (ring.size - ring.stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <div>
      <p className="mb-2 text-xs text-sr-muted">
        <Link href="/dashboard/physio/reminder" className="hover:text-sr-ink hover:underline">
          Patients
        </Link>{' '}
        &gt; {patient.name}
      </p>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={patient.name} size="lg" />
          <div>
            <h1 className="text-[22px] font-bold leading-tight tracking-tight text-sr-ink sm:text-[26px]">{patient.name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <StatusPill status={isActive ? 'Active' : 'Inactive'} />
              {typeof patient.age === 'number' && patient.age > 0 && <span className="text-[13px] text-sr-muted">Age {patient.age}</span>}
            </div>
          </div>
        </div>
        <Link
          href={`/dashboard/physio/reminder/${encodeURIComponent(patient.uid)}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-sr-control bg-white px-3.5 py-1.5 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf"
        >
          <ChevronLeft size={14} /> Back
        </Link>
      </div>

      {days.length === 0 ? (
        <p className="rounded-2xl border border-sr-line bg-white px-4 py-12 text-center text-sm text-sr-muted">
          No days have been assigned to {patient.name} yet.
        </p>
      ) : (
        <div className="grid gap-4 sm:gap-5">
          {/* The one thing a physio opening this page is usually here to
              check right now - today's status, before scrolling to history. */}
          <div
            className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 shadow-sm ${
              !todayEntry
                ? 'border-sr-line bg-white'
                : todayEntry.state === 'completed'
                  ? 'border-sr-green/30 bg-sr-green-soft'
                  : 'border-sr-primary/30 bg-sr-primary-soft'
            }`}
          >
            {!todayEntry ? (
              <Clock size={18} className="text-sr-muted" />
            ) : todayEntry.state === 'completed' ? (
              <CheckCircle2 size={18} className="text-sr-green" />
            ) : (
              <Clock size={18} className="text-sr-primary" />
            )}
            <span className={`text-sm font-semibold ${!todayEntry ? 'text-sr-muted' : todayEntry.state === 'completed' ? 'text-sr-green' : 'text-sr-primary'}`}>
              {!todayEntry
                ? `Nothing assigned to ${patient.name} today.`
                : todayEntry.state === 'completed'
                  ? `${patient.name} has completed all ${todayEntry.total} exercises today.`
                  : todayEntry.completed > 0
                    ? `${patient.name} has completed ${todayEntry.completed} of ${todayEntry.total} exercises today - ${todayEntry.total - todayEntry.completed} more to go.`
                    : `${patient.name} has not started today's ${todayEntry.total} exercise${todayEntry.total === 1 ? '' : 's'} yet.`}
            </span>
          </div>

          {/* ---------- Summary stats ---------- */}
          <div className="flex flex-col gap-5 rounded-2xl border border-sr-line bg-sr-green-soft/40 p-5 shadow-sm lg:flex-row lg:flex-wrap lg:items-center lg:gap-8">
            <div className="flex items-center gap-3">
              <div className="relative" style={{ width: ring.size, height: ring.size }}>
                <svg width={ring.size} height={ring.size} className="-rotate-90">
                  <circle cx={ring.size / 2} cy={ring.size / 2} r={radius} fill="none" stroke="var(--color-sr-shelf, #EEF2F0)" strokeWidth={ring.stroke} />
                  <circle
                    cx={ring.size / 2}
                    cy={ring.size / 2}
                    r={radius}
                    fill="none"
                    stroke="var(--color-sr-green, #1D8A4A)"
                    strokeWidth={ring.stroke}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - overallPct / 100)}
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-lg font-bold text-sr-ink">{overallPct}%</span>
              </div>
              <div>
                <p className="text-sm font-semibold text-sr-ink">Overall performance</p>
                <p className="text-xs text-sr-muted">
                  {totalAssignedDays ? `${totalCompletedDays} of ${totalAssignedDays} assigned days completed` : 'Nothing assigned yet'}
                </p>
                <div className="mt-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-20 shrink-0 text-[11px] font-medium text-sr-muted">Assigned</span>
                    <div className="h-2 w-32 overflow-hidden rounded-full bg-sr-shelf">
                      <div className="h-full w-full rounded-full bg-sr-primary" />
                    </div>
                    <span className="text-[11px] font-semibold text-sr-ink">{totalAssignedDays}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-20 shrink-0 text-[11px] font-medium text-sr-muted">Completed</span>
                    <div className="h-2 w-32 overflow-hidden rounded-full bg-sr-shelf">
                      <div className="h-full rounded-full bg-sr-green" style={{ width: `${overallPct}%` }} />
                    </div>
                    <span className="text-[11px] font-semibold text-sr-ink">{totalCompletedDays}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid flex-1 grid-cols-2 gap-4 lg:flex lg:flex-wrap lg:gap-8">
              <StatTile icon={Calendar} iconClass="text-sr-primary" bgClass="bg-sr-primary-soft" label="Total assigned" value={totalAssignedDays} unit="days" />
              <StatTile icon={CheckCircle2} iconClass="text-sr-green" bgClass="bg-sr-green-soft" label="Completed" value={totalCompletedDays} unit="days" />
              <StatTile icon={Clock} iconClass="text-sr-amber" bgClass="bg-sr-amber-soft" label="Not completed" value={totalMissedDays} unit="days" />
              <StatTile icon={Timer} iconClass="text-sr-muted" bgClass="bg-sr-shelf" label="Upcoming" value={totalUpcomingDays} unit="days" />
            </div>
          </div>

          {view === 'grid' && (
          <Panel
            title="Weekly completion"
            icon={Calendar}
            action={
              <div className="relative flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setViewMonth((m) => addMonths(m, -1))}
                  aria-label="Previous month"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setMonthPickerOpen((v) => !v)}
                  className="rounded-md px-2 py-1 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf"
                >
                  {monthLabel(viewMonth)}
                </button>
                <button
                  type="button"
                  onClick={() => canGoToNextMonth && setViewMonth((m) => addMonths(m, 1))}
                  aria-label="Next month"
                  aria-disabled={!canGoToNextMonth}
                  className={`flex h-7 w-7 items-center justify-center rounded-md text-sr-muted transition-colors ${
                    canGoToNextMonth ? 'hover:bg-sr-shelf hover:text-sr-ink' : 'cursor-not-allowed opacity-30'
                  }`}
                >
                  <ChevronRight size={16} />
                </button>

                {monthPickerOpen && (
                  <>
                    <button
                      type="button"
                      aria-label="Close month picker"
                      className="fixed inset-0 z-10 cursor-default"
                      onClick={() => setMonthPickerOpen(false)}
                    />
                    <div className="absolute right-0 top-full z-20 mt-2 flex items-center gap-2 rounded-lg border border-sr-control bg-white p-2.5 shadow-lg">
                      <select
                        aria-label="Month"
                        value={viewMonth.getMonth()}
                        onChange={(e) => {
                          setViewMonth((m) => new Date(m.getFullYear(), Number(e.target.value), 1));
                          setMonthPickerOpen(false);
                        }}
                        className="rounded-md border border-sr-control bg-white px-2 py-1.5 text-sm text-sr-ink outline-none focus:border-sr-primary"
                      >
                        {MONTH_NAMES.map((name, i) => (
                          <option key={name} value={i}>
                            {name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Year"
                        value={viewMonth.getFullYear()}
                        onChange={(e) => {
                          setViewMonth((m) => new Date(Number(e.target.value), m.getMonth(), 1));
                          setMonthPickerOpen(false);
                        }}
                        className="rounded-md border border-sr-control bg-white px-2 py-1.5 text-sm text-sr-ink outline-none focus:border-sr-primary"
                      >
                        {Array.from({ length: 5 }, (_, i) => todayDate.getFullYear() - 3 + i).map((year) => (
                          <option key={year} value={year}>
                            {year}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>
            }
          >
            <div className="flex flex-col gap-6 p-4 lg:flex-row lg:items-start lg:justify-between">
              {/* The day cells and week label share one grid, so each row's
                  height stays in sync with its label without separate fixed
                  heights. Cells stay a fixed, compact size regardless of
                  screen width - only the gap between the calendar and the
                  legend grows, via justify-between on the row above. */}
              <div className="w-full min-w-0 overflow-x-auto">
                <div className="grid w-fit grid-cols-[repeat(7,28px)_auto] gap-1.5 sm:gap-2">
                  {WEEKDAY_LABELS.map((label) => (
                    <span key={label} className="flex items-center justify-center pb-1 text-[10px] font-medium text-sr-muted">
                      {label}
                    </span>
                  ))}
                  <span />

                  {heatmap.map((week, wi) => (
                    <React.Fragment key={wi}>
                      {week.map((cell, ci) => {
                        const state = cell.day?.state;
                        const hasDay = !!cell.day;
                        // A future day shows plain "upcoming" grey - nothing
                        // has happened yet either way, so a split reads as
                        // misleading rather than informative.
                        const segments = state === 'upcoming' ? [] : daySegments(cell.day);
                        const split = splitBackground(segments);
                        return (
                          <button
                            key={ci}
                            type="button"
                            disabled={!hasDay}
                            onClick={() => hasDay && setSelectedDate((d) => (d === cell.date ? null : cell.date))}
                            aria-pressed={selectedDate === cell.date}
                            style={split ? { background: split } : undefined}
                            className={`group relative flex h-7 w-7 items-center justify-center rounded-md text-[10px] font-bold text-white ${
                              split ? '' : state ? STATE_BG[state] : 'bg-sr-shelf'
                            } ${hasDay ? 'cursor-pointer' : 'cursor-default'} ${
                              selectedDate === cell.date ? 'ring-2 ring-sr-ink/40 ring-offset-1' : ''
                            }`}
                          >
                            {!split && state === 'completed' && '✓'}
                            {!split && state === 'missed' && '!'}
                            <span
                              className={`pointer-events-none absolute bottom-full z-10 mb-1.5 whitespace-nowrap rounded-md bg-sr-ink px-2 py-1 text-[11px] font-semibold text-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100 ${
                                ci === 0
                                  ? 'left-0'
                                  : ci === WEEKDAY_LABELS.length - 1
                                    ? 'right-0'
                                    : 'left-1/2 -translate-x-1/2'
                              }`}
                            >
                              {prettyDay(cell.date)} ·{' '}
                              {split && cell.day ? segmentsLabel(cell.day, segments) : stateLabel(state, cell.day?.completed ?? 0, cell.day?.total ?? 0)}
                            </span>
                          </button>
                        );
                      })}
                      <span className="flex items-center whitespace-nowrap pl-2 text-xs text-sr-muted">
                        {weekRowLabel(monthWeeks[wi], today)}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="grid shrink-0 grid-flow-col grid-rows-3 gap-x-8 gap-y-2 border-t border-sr-line pt-4 text-[12px] text-sr-muted lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-sr-green" /> Completed
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-sr-amber" /> Not completed
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-sr-primary" /> Today
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-sr-control" /> Upcoming
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-sr-shelf" /> Nothing assigned
                </span>
                <span className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: 'linear-gradient(135deg, var(--color-sr-green, #1D8A4A) 50%, var(--color-sr-amber, #B8660B) 50%)' }}
                  />
                  One session done, one not
                </span>
              </div>
            </div>

            {selectedDate && (() => {
              const day = days.find((d) => d.date === selectedDate);
              if (!day) return null;
              return (
                <div className="mx-4 mb-4 rounded-lg border border-sr-line bg-sr-shelf/40 p-3">
                  <p className="text-sm font-semibold text-sr-ink">
                    {prettyDay(day.date)} · {stateLabel(day.state, day.completed, day.total)}
                  </p>
                  <p className="mt-1 text-xs text-sr-muted">
                    {day.completedNames.length > 0 ? (
                      <>
                        <span className="font-semibold text-sr-green">Done: </span>
                        {day.completedNames.join(', ')}
                      </>
                    ) : (
                      'Nothing completed this day.'
                    )}
                  </p>
                </div>
              );
            })()}
          </Panel>
          )}

          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setView('grid')}
              aria-pressed={view === 'grid'}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                view === 'grid' ? 'bg-sr-primary text-white' : 'border border-sr-control bg-white text-sr-muted hover:bg-sr-shelf'
              }`}
            >
              <LayoutGrid size={14} /> Grid view
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              aria-pressed={view === 'list'}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                view === 'list' ? 'bg-sr-primary text-white' : 'border border-sr-control bg-white text-sr-muted hover:bg-sr-shelf'
              }`}
            >
              <List size={14} /> List view
            </button>
          </div>

          {view === 'list' && (
          <Panel title="Day by day" icon={Activity}>
            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {days.map((d) => {
                const tone = boxTone(d.state, d.completed, d.total);
                const isOpen = expanded.has(d.date);
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => toggleExpanded(d.date)}
                    className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left shadow-sm transition-shadow hover:shadow-md ${BOX_STYLE[tone]} ${
                      isOpen ? 'ring-2 ring-sr-ink/30 ring-offset-2' : ''
                    }`}
                  >
                    <span className="text-xs font-semibold opacity-90">{prettyDay(d.date)}</span>
                    <span className="text-lg font-bold">
                      {d.completed}/{d.total}
                    </span>
                    <span className="text-xs font-medium opacity-90">{BOX_LABEL[tone]}</span>
                    {isOpen && (
                      <span className="mt-1 text-[11px] opacity-90">
                        {d.completedNames.length > 0 ? `Done: ${d.completedNames.join(', ')}` : 'Nothing completed this day.'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </Panel>
          )}
        </div>
      )}
    </div>
  );
}

function StatTile({
  icon: Icon,
  iconClass,
  bgClass,
  label,
  value,
  unit,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  iconClass: string;
  bgClass: string;
  label: string;
  value: number;
  unit: string;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${bgClass} ${iconClass}`}>
        <Icon size={18} />
      </span>
      <div>
        <p className="text-xs text-sr-muted">{label}</p>
        <p className="text-sm font-bold text-sr-ink">
          {value} <span className="font-normal text-sr-muted">{unit}</span>
        </p>
      </div>
    </div>
  );
}
