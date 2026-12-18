/**
 * Reminder → Patients: everyone in this physio's Reminder - their whole
 * caseload (synced in automatically) plus anyone joined with the Reminder
 * code or added by phone. Add patient adds one by verified phone and details.
 */

'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Avatar, PageHeader } from '@/components/dashboard/ui';
import { Activity, BarChart, Calendar, Plus, Search } from '@/components/icons';

export interface ReminderPatientRow {
  uid: string;
  name: string;
  code: string;
  age: number | null;
  /** The patient's own profile photo, read from Storage; '' if they have none. */
  photoUrl?: string;
  /** Phase 1 days assigned by this physio. */
  days: number;
  /** Of `days`, how many are fully completed - every exercise assigned that day ticked off. */
  completedDays: number;
  /**
   * `done` only once every assigned day is fully completed (see
   * `completedDays`); `started` for any other patient with days assigned;
   * `not_started` for nothing assigned yet.
   */
  status?: 'not_started' | 'started' | 'done';
}

const BUTTON =
  'inline-flex items-center gap-1.5 rounded-lg border border-sr-control bg-white px-3.5 py-1.5 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf';

const STATUS_BADGE: Record<
  NonNullable<ReminderPatientRow['status']>,
  { label: string; className: string; dot: string }
> = {
  done: { label: 'Completed', className: 'bg-sr-green-soft text-sr-green', dot: 'bg-sr-green' },
  started: { label: 'Assigned', className: 'bg-sr-amber-soft text-sr-amber', dot: 'bg-sr-amber' },
  not_started: { label: 'Not assigned', className: 'bg-sr-shelf text-sr-muted', dot: 'bg-sr-muted' },
};

/** Days left to complete, not the total assigned - "Completed" already covers the all-done case. */
function remainingDaysLabel(r: ReminderPatientRow): string {
  if (!r.days) return 'Nothing assigned yet';
  const remaining = r.days - r.completedDays;
  if (remaining <= 0) return 'All days completed';
  return `${remaining} day${remaining === 1 ? '' : 's'} left`;
}

/** The progress card: days completed out of days assigned, as a percentage bar. */
function ProgressCard({ r }: { r: ReminderPatientRow }) {
  const pct = r.days ? Math.round((r.completedDays / r.days) * 100) : 0;
  return (
    <div className="flex w-full shrink-0 flex-col gap-1.5 rounded-xl border border-sr-line bg-sr-shelf/50 px-3 py-2.5 sm:w-64 md:w-72 lg:w-80">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-sr-muted">
          <Calendar size={13} />
          {r.completedDays} / {r.days} days completed
        </span>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
            pct > 0 ? 'bg-sr-green-soft text-sr-green' : 'bg-white text-sr-muted'
          }`}
        >
          {pct}%
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-sr-line/70">
        <div className="h-full rounded-full bg-sr-green transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ReminderPatientsView({
  template,
  patients,
}: {
  /** Chosen on the Templates page: each patient's Assign link starts with it. */
  template?: { id: string; name: string };
  patients: ReminderPatientRow[];
}) {
  const [query, setQuery] = useState('');

  const visiblePatients = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (r) => r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q) || r.uid.toLowerCase().includes(q)
    );
  }, [patients, query]);

  return (
    <div>
      <PageHeader
        title="Reminder patients"
        description={`${patients.length} patient${patients.length === 1 ? '' : 's'} in Reminder`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {patients.length > 0 && (
              <div className="relative">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sr-muted" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by name or ID"
                  aria-label="Search by name or ID"
                  className="min-w-55 rounded-lg border border-sr-control bg-white py-2 pl-9 pr-3 text-[13px] text-sr-ink outline-none focus:border-sr-primary focus:ring-2 focus:ring-sr-primary/20"
                />
              </div>
            )}
            {/* Phone, one-time code, then their details - as the full dashboard's Add patient. */}
            <Link
              href="/dashboard/physio/reminder/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sr-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sr-primary-hover"
            >
              <Plus size={15} /> Add patient
            </Link>
          </div>
        }
      />

      {template && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sr-primary/30 bg-sr-primary-soft px-4 py-3 text-sm text-sr-ink">
          <span>
            Choose a patient to assign the <b>{template.name}</b> template to.
          </span>
          <Link href="/dashboard/physio/reminder" className="text-xs font-semibold text-sr-muted hover:text-sr-ink">
            Cancel
          </Link>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-sr-line bg-white">
        {patients.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-sr-muted">
            No patients in Reminder yet. Use <span className="font-semibold">Add patient</span> to add one by phone, or
            share your Reminder code from Join requests.
          </p>
        ) : visiblePatients.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-sr-muted">No matches for &quot;{query}&quot;.</p>
        ) : (
          <ul>
            {visiblePatients.map((r) => (
              <li key={r.uid} className="flex flex-wrap items-center gap-3 border-t border-sr-line px-4 py-4 first:border-t-0">
                <Avatar name={r.name} photoUrl={r.photoUrl} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-sr-ink">
                    {r.name}
                    {r.age ? ` · ${r.age}` : ''}
                  </span>
                  <span className="block text-xs text-sr-muted">
                    {r.code} · {remainingDaysLabel(r)}
                  </span>
                </span>
                <ProgressCard r={r} />
                {r.status && (
                  <span
                    className={`inline-flex w-30 shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_BADGE[r.status].className}`}
                  >
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_BADGE[r.status].dot}`} />
                    {STATUS_BADGE[r.status].label}
                  </span>
                )}
                <Link
                  href={`/dashboard/physio/reminder/${encodeURIComponent(r.uid)}${
                    template ? `?template=${encodeURIComponent(template.id)}` : ''
                  }`}
                  className={
                    template
                      ? `${BUTTON} w-44 justify-center border-sr-primary text-sr-primary`
                      : 'inline-flex w-44 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-sr-green-soft px-3.5 py-1.5 text-sm font-semibold text-sr-green transition-colors hover:brightness-95'
                  }
                >
                  <Activity size={15} className="shrink-0" />
                  <span className="truncate">{template ? `Assign ${template.name}` : 'Assign exercises'}</span>
                </Link>
                <Link
                  href={`/dashboard/physio/reminder/${encodeURIComponent(r.uid)}/report`}
                  aria-label={`${r.name}'s completion report`}
                  title="Completion report"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sr-control bg-white text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink"
                >
                  <BarChart size={15} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
