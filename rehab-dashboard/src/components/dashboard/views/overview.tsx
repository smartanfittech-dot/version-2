/**
 * The doctor's home, as the Smartan Rehab wireflow draws it. (A physio's is
 * `today.tsx`.)
 *
 * The patients who need attention first, the caseload table and this week's
 * numbers. Every figure comes from `src/lib/data/overview.ts`; nothing here
 * invents a number, and a panel with no data behind it (messages, trend
 * statuses) is left out rather than faked.
 */

'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { NotificationBell } from '@/components/notifications';
import type { Overview, OverviewPatient } from '@/lib/data/overview';
import { Avatar, PageHeader, StatusPill } from '../ui';
import { PAIN_RISK_TONE, painRisk, painText } from '@/shared/painRisk';

const OUTLINE_LINK =
  'inline-flex items-center gap-1.5 rounded-lg border border-sr-control bg-white px-3 py-2 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf';

function localKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/*
 * The browser's clock, to the minute. Read through useSyncExternalStore so the
 * server render (no clock: null) and the first client render agree, and the
 * view re-renders once a minute to move the "now" marker.
 */
const subscribeMinute = (onChange: () => void) => {
  const t = setInterval(onChange, 60_000);
  return () => clearInterval(t);
};
const currentMinute = () => Math.floor(Date.now() / 60_000);
const noMinute = () => null;

function useNow() {
  const minute = useSyncExternalStore(subscribeMinute, currentMinute, noMinute);
  return useMemo(() => (minute === null ? null : new Date(minute * 60_000)), [minute]);
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-sr-line bg-white ${className}`}>{children}</section>;
}

export function OverviewView({ overview, patientsHref }: { overview: Overview; patientsHref: string }) {
  const now = useNow();
  const todayKey = now ? localKey(now) : null;

  const dateLabel = now
    ? now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : '';

  const names = useMemo(() => new Map(overview.patients.map((p) => [p.uid, p.name])), [overview.patients]);
  /** Each patient's condition (from their intake form), or null when none is recorded. */
  const conditions = useMemo(
    () => new Map(overview.patients.map((p) => [p.uid, p.program === NO_CONDITION ? null : p.program])),
    [overview.patients]
  );
  const patientName = (uid: string) => names.get(uid) ?? 'Patient';

  /*
   * Off track on adherence, or reporting pain of 6 or more in their latest
   * session - the patients in pain first, worst first, whatever their
   * attendance.
   */
  const needYou = overview.patients
    .filter((p) => p.status !== 'On track' || painRisk(p.pain) === 'At risk')
    .sort((a, b) => {
      const atRisk = (p: OverviewPatient) => (painRisk(p.pain) === 'At risk' ? p.pain?.score ?? 6 : -1);
      return atRisk(b) - atRisk(a);
    });
  const stat = (key: string) => overview.stats.find((s) => s.key === key);

  /** The list a tile opened, if any: who is behind that number. */
  type ListKey = 'sessions' | 'sessionsDone';
  const [upcomingOpen, setUpcomingOpen] = useState<ListKey | null>(null);
  const noTime = (rows: { uid: string; date: string }[]) => rows.map((d) => ({ ...d, time: null as string | null }));
  const upcomingLists: Record<ListKey, { title: string; kind: 'upcoming' | 'completed'; rows: { uid: string; date: string; time: string | null }[] }> = {
    sessions: { title: 'Upcoming sessions', kind: 'upcoming', rows: noTime(overview.upcomingDays) },
    sessionsDone: { title: 'Sessions completed', kind: 'completed', rows: noTime(overview.completedDays) },
  };

  return (
    <div>
      <PageHeader title="Today" description={dateLabel} action={<NotificationBell />} />

      <div className="grid gap-4">
        {/*
          Side by side only on wide screens. minmax(0, …) lets the patient tables scroll inside their
          cards instead of squeezing the right column - on a laptop that crushed the week tiles until
          their text ran into each other. Below 2xl the right column drops underneath, full width.
        */}
        <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="grid min-w-0 gap-4">
            {/* Patients who need you today */}
            <Card>
              <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
                <h2 className="text-[15px] font-semibold text-sr-ink">Patients who need you today</h2>
                <span className="text-xs text-sr-muted">
                  {needYou.length} of {overview.patients.length} patients
                </span>
              </div>
              {needYou.length === 0 ? (
                <p className="px-4 pb-5 text-sm text-sr-muted">
                  {overview.patients.length ? 'Everyone is on track.' : 'No patients yet.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-y border-sr-line bg-sr-shelf text-left text-xs text-sr-muted">
                        <th className="px-4 py-2.5 font-semibold">Patient</th>
                        <th className="px-3 py-2.5 font-semibold">Condition</th>
                        <th className="px-3 py-2.5 font-semibold">Status</th>
                        <th className="px-3 py-2.5 font-semibold">Pain</th>
                        <th className="px-3 py-2.5 font-semibold">Adherence (14 days)</th>
                        <th className="px-4 py-2.5" />
                      </tr>
                    </thead>
                    <tbody>
                      {needYou.slice(0, 5).map((p) => {
                        const condition = conditions.get(p.uid) ?? null;
                        return (
                          <tr key={p.uid} className="border-t border-sr-line first:border-t-0">
                            <td className="px-4 py-3">
                              <span className="flex min-w-0 items-center gap-3">
                                <Avatar name={p.name} />
                                <span className="min-w-0">
                                  <span className="block truncate font-semibold text-sr-ink">{p.name}</span>
                                  <span className="block truncate text-xs text-sr-muted">{needReason(p)}</span>
                                </span>
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              {condition ? (
                                <span className="block max-w-[12rem] truncate font-medium text-sr-ink" title={condition}>
                                  {condition}
                                </span>
                              ) : (
                                <span className="text-sr-muted">Not assessed</span>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <StatusPill status={p.status} />
                            </td>
                            <td className="px-3 py-3">
                              <PainBadge pain={p.pain} />
                            </td>
                            <td className="px-3 py-3 font-medium text-sr-body tabular-nums">{p.adherence}%</td>
                            <td className="px-4 py-3 text-right">
                              <Link href={patientsHref} className={OUTLINE_LINK.replace('px-3 py-2', 'px-3 py-1.5')}>
                                Open
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* The caseload */}
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
                <h2 className="text-[15px] font-semibold text-sr-ink">
                  Patients
                </h2>
                <Link href={patientsHref} className="text-sm font-semibold text-sr-primary hover:underline">
                  View all
                </Link>
              </div>
              {overview.patients.length === 0 ? (
                <p className="px-4 pb-5 text-sm text-sr-muted">
                  No patients yet. They join a physiotherapist with that physiotherapist&apos;s practice code.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-sr-muted">
                        <th className="px-4 py-2.5 font-medium">Patient</th>
                        <th className="px-3 py-2.5 font-medium">Condition</th>
                        <th className="px-3 py-2.5 font-medium">Status</th>
                        <th className="px-3 py-2.5 font-medium">Pain</th>
                        <th className="px-3 py-2.5 font-medium">Adherence (14 days)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.patients.map((p) => (
                        <tr
                          key={p.uid}
                          className="border-t border-sr-line transition-colors hover:bg-sr-shelf"
                        >
                          <td className="px-4 py-3">
                            <span className="flex items-center gap-3">
                              <Avatar name={p.name} />
                              <span className="min-w-0">
                                <Link href={patientsHref} className="block truncate font-semibold text-sr-ink hover:underline">
                                  {p.name}
                                </Link>
                                <span className="block text-xs text-sr-muted">{p.code}</span>
                              </span>
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <span className="block max-w-[14rem] truncate text-sr-body">{p.program}</span>
                            <span className="block text-xs text-sr-muted">{p.programDetail}</span>
                          </td>
                          <td className="px-3 py-3">
                            <StatusPill status={p.status} />
                          </td>
                          <td className="px-3 py-3">
                            <PainBadge pain={p.pain} />
                          </td>
                          <td className="w-40 px-3 py-3">
                            <span className="block text-sr-body">{p.adherence}%</span>
                            <span className="mt-1 block h-1.5 rounded-full bg-sr-grey-soft">
                              <span
                                className={`block h-1.5 rounded-full ${
                                  p.adherence >= 70 ? 'bg-sr-primary' : p.adherence > 0 ? 'bg-sr-amber' : 'bg-sr-control'
                                }`}
                                style={{ width: `${Math.max(p.adherence, 2)}%` }}
                              />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <div className="grid min-w-0 gap-4">
            {/* This week so far */}
            <Card className="p-4">
              <h2 className="text-[15px] font-semibold text-sr-ink">This week so far</h2>
              {/* Four across when full width, two in the side column on wide screens. */}
              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-2">
                <WeekTile
                  label="Sessions completed"
                  value={String(stat('completed')?.series.reduce((a, b) => a + b, 0) ?? 0)}
                  trend={stat('completed')?.trend}
                  unit="vs last week"
                  onClick={() => setUpcomingOpen('sessionsDone')}
                />
                <WeekTile
                  label="Upcoming sessions"
                  value={stat('upcoming')?.value ?? '0'}
                  caption="Assigned from today"
                  onClick={() => setUpcomingOpen('sessions')}
                />
                <WeekTile label="Average adherence" value={stat('adherence')?.value ?? '0%'} trend={stat('adherence')?.trend} unit="points" />
                <WeekTile label="Pending check-ins" value={stat('pending')?.value ?? '0'} caption="Awaiting review" />
              </div>
            </Card>
          </div>
        </div>
      </div>

      {upcomingOpen && (
        <UpcomingList
          title={upcomingLists[upcomingOpen].title}
          kind={upcomingLists[upcomingOpen].kind}
          rows={upcomingLists[upcomingOpen].rows}
          name={patientName}
          condition={(uid) => conditions.get(uid) ?? null}
          href={patientsHref}
          todayKey={todayKey}
          onClose={() => setUpcomingOpen(null)}
        />
      )}
    </div>
  );
}

/* ---------- pieces ---------- */

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Today", "Tomorrow", "Yesterday" or "Thu 2 Oct" for a YYYY-MM-DD key. */
function dayWord(key: string, todayKey: string | null) {
  if (todayKey && key === todayKey) return 'Today';
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (todayKey) {
    const [ty, tm, td] = todayKey.split('-').map(Number);
    if (localKey(new Date(ty, tm - 1, td + 1)) === key) return 'Tomorrow';
    if (localKey(new Date(ty, tm - 1, td - 1)) === key) return 'Yesterday';
  }
  return `${WEEKDAYS_SHORT[date.getDay()]} ${d} ${MONTHS_SHORT[m - 1]}`;
}

/** Who is behind a tile: each patient with their date - soonest first when upcoming, latest first when completed. */
function UpcomingList({
  title,
  kind,
  rows,
  name,
  condition,
  href,
  todayKey,
  onClose,
}: {
  title: string;
  kind: 'upcoming' | 'completed';
  rows: { uid: string; date: string; time: string | null }[];
  name: (uid: string) => string;
  condition: (uid: string) => string | null;
  href: string;
  todayKey: string | null;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-sr-line bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-sr-line px-4 py-3">
          <div>
            <h2 className="text-[15px] font-semibold text-sr-ink">{title}</h2>
            <p className="text-xs text-sr-muted">
              {rows.length} {kind} · {new Set(rows.map((r) => r.uid)).size} patient
              {new Set(rows.map((r) => r.uid)).size === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm font-semibold text-sr-muted hover:bg-sr-shelf hover:text-sr-ink"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        {rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-sr-muted">
            {kind === 'upcoming' ? 'Nothing upcoming.' : 'Nothing completed yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-sr-line overflow-y-auto">
            {rows.map((r, i) => (
              <li key={`${r.uid}-${r.date}-${r.time ?? i}`} className="flex items-center gap-3 px-4 py-2.5">
                <Avatar name={name(r.uid)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-sr-ink">{name(r.uid)}</p>
                  <p className="truncate text-xs text-sr-muted">{condition(r.uid) ?? 'Not assessed'}</p>
                </div>
                <span className="flex-shrink-0 text-right text-xs font-semibold text-sr-body">
                  {dayWord(r.date, todayKey)}
                  {r.time && <span className="block font-normal text-sr-muted">{r.time}</span>}
                </span>
                <Link href={href} className={OUTLINE_LINK.replace('px-3 py-2', 'px-3 py-1.5')}>
                  Open
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** What the data layer calls a patient with no condition recorded. */
const NO_CONDITION = 'No condition set';

function WeekTile({
  label,
  value,
  trend,
  unit,
  caption,
  onClick,
}: {
  label: string;
  value: string;
  trend?: { percent: number; direction: 'up' | 'down' | 'flat' };
  unit?: string;
  caption?: string;
  /** Makes the tile a button, e.g. to list who is behind the number. */
  onClick?: () => void;
}) {
  const tone =
    trend?.direction === 'up' ? 'text-sr-green' : trend?.direction === 'down' ? 'text-sr-amber' : 'text-sr-muted';
  const sign = trend?.direction === 'up' ? '+' : trend?.direction === 'down' ? '−' : '';

  // Nothing behind a zero (or a count still loading), so there is no one to list.
  const open = value !== '0' && value !== '–' ? onClick : undefined;

  const body = (
    <>
      <p className="text-xs text-sr-muted">{label}</p>
      <p className="mt-1 text-[28px] font-bold leading-none text-sr-ink">{value}</p>
      <p className={`mt-1.5 text-xs font-medium ${trend ? tone : 'text-sr-muted'}`}>
        {trend ? (trend.direction === 'flat' ? 'No change' : `${sign}${trend.percent}% ${unit ?? ''}`) : caption}
        {open && <span className="ml-1 text-sr-primary">· See who</span>}
      </p>
    </>
  );

  return open ? (
    <button
      type="button"
      onClick={open}
      className="rounded-xl border border-sr-line bg-sr-shelf p-3.5 text-left transition-colors hover:border-sr-primary hover:bg-sr-primary-soft/40"
    >
      {body}
    </button>
  ) : (
    <div className="rounded-xl border border-sr-line bg-sr-shelf p-3.5">{body}</div>
  );
}

function needReason(p: OverviewPatient) {
  const pain = painRisk(p.pain) === 'At risk' && p.pain ? `${painText(p.pain)} on ${shortDay(p.pain.date)} · ` : '';
  if (p.status === 'Not started') return `${pain}${p.programDetail} · no sessions in the last 14 days`;
  return `${pain}${p.adherence}% adherence over 14 days · ${p.programDetail}`;
}

/** "5 Oct" from YYYY-MM-DD. */
function shortDay(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** The patient's latest pain as a coloured badge, or a dash when they logged none in 14 days. */
function PainBadge({ pain }: { pain: OverviewPatient['pain'] }) {
  if (!pain) return <span className="text-sr-muted">—</span>;
  const risk = painRisk(pain);
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${PAIN_RISK_TONE[risk]}`}
      title={`Latest session, ${shortDay(pain.date)} · 6-10 at risk, 1-5 moderate, 0 good`}
    >
      {risk === 'Good' ? 'Good' : `${painText(pain).replace('Pain ', '')} · ${risk}`}
    </span>
  );
}
