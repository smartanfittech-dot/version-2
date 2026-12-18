/**
 * The physiotherapist's home - "Today": the patients who need them, in the
 * order to get to them (see `todayQueue`). Each row goes straight to what it
 * needs: the painful set in the 3D viewer, the assessment form, or the chat.
 */

'use client';

import React, { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Search } from '@/components/icons';
import { NotificationBell } from '@/components/notifications';
import type { CaseloadRow } from '@/lib/data/overview';
import { todayQueue, weekRate } from '@/lib/caseload/today';
import { Avatar, PageHeader } from '../ui';

const PATIENTS = '/dashboard/physio/patients';
const MESSAGES = '/dashboard/physio/messaging';
const JOIN_REQUESTS = '/dashboard/physio/join-requests';

const BUTTON = 'inline-flex flex-shrink-0 items-center whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors';
const OUTLINE = `${BUTTON} border border-sr-control bg-white text-sr-ink group-hover:bg-sr-shelf`;

const noSubscribe = () => () => {};
const dateLabel = () =>
  new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const noDate = () => '';

interface Item {
  row: CaseloadRow;
  href: string;
  reason: React.ReactNode;
}

export function TodayView({
  rows,
  waiting,
  welcomeFullAccess,
}: {
  rows: CaseloadRow[];
  /** Patients waiting to join, for the banner. */
  waiting: string[];
  /** True for exactly one page load, right after the admin upgrades this physio from Reminder to the full dashboard. */
  welcomeFullAccess: boolean;
}) {
  const date = useSyncExternalStore(noSubscribe, dateLabel, noDate);
  const [showWelcome, setShowWelcome] = useState(welcomeFullAccess);
  const { pain, assessment, plan } = todayQueue(rows);
  const total = pain.length + assessment.length + plan.length;

  return (
    <div>
      <PageHeader
        title="Today"
        description={date}
        action={
          <>
            <form action={PATIENTS} role="search" className="hidden md:block">
              <label className="flex w-64 items-center gap-2 rounded-lg border border-sr-control bg-white px-3 py-2 text-sm focus-within:border-sr-primary">
                <Search size={16} className="flex-shrink-0 text-sr-muted" />
                <input
                  type="search"
                  name="q"
                  placeholder="Search patients"
                  aria-label="Search patients"
                  className="min-w-0 flex-1 bg-transparent text-sr-ink outline-none placeholder:text-sr-muted"
                />
              </label>
            </form>
            <Link href={MESSAGES} className={`${OUTLINE.replace('py-1.5', 'py-2.5')} hover:bg-sr-shelf`}>
              Message a patient
            </Link>
            <NotificationBell />
          </>
        }
      />

      {showWelcome && <Welcome onClose={() => setShowWelcome(false)} />}

      <div className="grid gap-4">
        {waiting.length > 0 && <JoinBanner names={waiting} />}

        <section className="rounded-xl border border-sr-line bg-white">
          <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4">
            <h2 className="text-[15px] font-semibold text-sr-ink">Patients who need you today</h2>
            <span className="text-xs text-sr-muted">
              {total} of {rows.length} patients
            </span>
          </div>
          {total === 0 && (
            <p className="px-4 pb-5 text-sm text-sr-muted">{rows.length ? 'Nobody needs you today.' : 'No patients yet.'}</p>
          )}
          <Group
            title="Pain 8 or more"
            hint="In a set on their last two session days this week"
            tone="bg-sr-red"
            action="View set"
            items={pain.map((row) => ({ row, href: row.recentPain!.href, reason: <PainLine row={row} /> }))}
          />
          <Group
            title="Waiting for initial assessment"
            hint="On your list, not assessed yet"
            tone="bg-sr-blue"
            action="Start assessment"
            items={assessment.map((row) => ({
              row,
              href: `${PATIENTS}?${new URLSearchParams({ assess: row.uid })}`,
              reason: row.assessment ? 'Booked, form not filled in' : 'Added, no assessment yet',
            }))}
          />
          <Group
            title="Not following their plan"
            hint="Under 70% of their sessions done in the last 7 days"
            tone="bg-sr-amber"
            action="Message"
            items={plan.map((row) => ({
              row,
              href: `${MESSAGES}?${new URLSearchParams({ patient: row.uid })}`,
              reason: `${Math.min(row.week.done, row.week.assigned)} of ${row.week.assigned} sessions done in the last 7 days · ${weekRate(row)}%`,
            }))}
          />
        </section>
      </div>
    </div>
  );
}

/** One priority's patients, under a header saying why they are here. Hidden when empty. */
function Group({
  title,
  hint,
  tone,
  action,
  items,
}: {
  title: string;
  hint: string;
  /** The dot's colour class. */
  tone: string;
  action: string;
  items: Item[];
}) {
  if (!items.length) return null;
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-2 border-y border-sr-line bg-sr-shelf px-4 py-2 text-xs">
        <span className={`h-2 w-2 flex-shrink-0 self-center rounded-full ${tone}`} />
        <span className="font-semibold text-sr-ink">
          {title} · {items.length}
        </span>
        <span className="text-sr-muted">{hint}</span>
      </div>
      <ul>
        {items.map(({ row, href, reason }, i) => (
          <li key={row.uid} className={i ? 'border-t border-sr-line' : ''}>
            <Link href={href} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-sr-shelf">
              <Avatar name={row.name} photoUrl={row.photoUrl} />
              <span className="w-56 min-w-0 flex-shrink-0">
                <span className="block truncate font-semibold text-sr-ink">{row.name}</span>
                <span className="block truncate text-xs text-sr-muted" title={row.condition}>
                  {row.condition}
                </span>
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-sr-body">{reason}</span>
              <span className={OUTLINE}>{action}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "Pain 9/10 · Squat, set 2 · 16 Dec", the score in red. */
function PainLine({ row }: { row: CaseloadRow }) {
  return row.recentPain!.parts.map((p, i) =>
    p.pain ? (
      <strong key={i} className="font-bold text-sr-red">
        {p.text}
      </strong>
    ) : (
      <React.Fragment key={i}>{p.text}</React.Fragment>
    )
  );
}

function JoinBanner({ names }: { names: string[] }) {
  const who =
    names.length === 1
      ? names[0]
      : names.length === 2
        ? `${names[0]} and ${names[1]}`
        : `${names[0]} and ${names.length - 1} others`;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#CFE0F5] bg-[#EEF4FC] px-4 py-3">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-sm font-semibold text-sr-blue">
        {names.length}
      </span>
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-semibold text-sr-ink">{who} asked to join you</span>{' '}
        <span className="text-sr-muted">They entered your code in the app.</span>
      </p>
      <Link
        href={JOIN_REQUESTS}
        className="inline-flex items-center rounded-lg bg-sr-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sr-primary-hover"
      >
        Review requests
      </Link>
    </div>
  );
}

/*
 * One-time welcome after the admin upgrades this physio to the full
 * dashboard - blocks the dashboard behind it until acknowledged.
 */
function Welcome({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div role="dialog" aria-label="Welcome to the full dashboard" className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sr-green-soft text-3xl">🎉</span>
        <h2 className="mt-4 text-lg font-bold text-sr-ink">
          Congratulations — you&apos;re now using Smartan Rehab&apos;s full feature set.
        </h2>
        <p className="mt-2 text-sm text-sr-muted">
          Build each patient&apos;s program with exercises from the Exercise Library — no need to create one manually.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-lg bg-sr-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sr-primary-hover"
        >
          Okay, got it
        </button>
      </div>
    </div>
  );
}
