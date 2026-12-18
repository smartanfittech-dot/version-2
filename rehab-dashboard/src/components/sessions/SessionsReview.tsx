/**
 * Sessions — Review & Audit
 *
 * The portal's session review, in rehab terms: one row per visit, prescribed
 * against performed, with the flag column calling out the visits worth opening.
 * Clicking a row opens the motion replay directly.
 *
 * Sessions are the patient app's recordings (`users/{uid}/sessions`), read and
 * scoped server-side: a doctor sees every patient, a physiotherapist their own
 * caseload. Motion clips for the day on screen are fetched as the day changes,
 * so executed reps fill in after the rows appear.
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { Role } from '@/config/rbac';
import {
  Activity,
  AlertTriangle,
  Building,
  Calendar,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
} from '@/components/icons';
import {
  INTENSITY,
  flagReason,
  fmtDay,
  fmtTime,
  isoDay,
  loadSessionClips,
  sessionFromRecord,
  type ClipFacts,
  type SessionRecord,
} from '@/lib/sessions/model';
import { Avatar, PageHeader } from '@/components/dashboard/ui';
import MotionReplayModal from './MotionReplayModal';


const TABLE_HEADS = ['Date & Time', 'Program', 'Patient', 'Planned', 'Executed', 'Exercises', 'Flag'];

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const next = new Date(y, m - 1, d);
  next.setDate(next.getDate() + delta);
  return isoDay(next);
}

export default function SessionsReview({
  role,
  records,
}: {
  role: Role;
  /** Already scoped to what this user may review. */
  records: SessionRecord[];
}) {
  const isDoctor = role === 'doctor';

  const [today] = useState(() => new Date());
  const [clips, setClips] = useState<Map<string, ClipFacts | null>>(() => new Map());
  // Open on the latest day with a recording, so the page never starts empty.
  const [day, setDay] = useState(() => (records[0] ? isoDay(new Date(records[0].start)) : isoDay(new Date())));
  const [clinic, setClinic] = useState('all');
  const [program, setProgram] = useState('all');
  const [physio, setPhysio] = useState('all');
  const [replayId, setReplayId] = useState<string | null>(null);

  const visible = useMemo(() => records.map((r) => sessionFromRecord(r, clips)), [records, clips]);

  // Fetch the takes for the day on screen; the clip cache makes revisits free.
  useEffect(() => {
    const dayRecords = records.filter((r) => isoDay(new Date(r.start)) === day);
    let cancelled = false;
    loadSessionClips(dayRecords).then((loaded) => {
      if (cancelled || loaded.size === 0) return;
      setClips((prev) => new Map([...prev, ...loaded]));
    });
    return () => {
      cancelled = true;
    };
  }, [records, day]);

  const clinicOptions = useMemo(() => [...new Set(visible.map((s) => s.clinic))], [visible]);
  const programOptions = useMemo(() => [...new Set(visible.map((s) => s.program))], [visible]);
  const physioOptions = useMemo(() => [...new Set(visible.map((s) => s.physio))], [visible]);

  /** The day's sessions — what the headline counts describe. */
  const scoped = useMemo(
    () => visible.filter((s) => s.day === day && (clinic === 'all' || s.clinic === clinic)),
    [visible, day, clinic]
  );

  const rows = useMemo(
    () =>
      scoped.filter(
        (s) => (program === 'all' || s.program === program) && (physio === 'all' || s.physio === physio)
      ),
    [scoped, program, physio]
  );

  const total = scoped.length;
  const asPlanned = scoped.filter((s) => !s.flagged).length;
  const flagged = scoped.filter((s) => s.flagged).length;
  const replay = visible.find((s) => s.id === replayId) ?? null;
  const loading = scoped.some((s) => !s.clipsLoaded);
  const isToday = day === isoDay(today);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Session analysis"
        description="Planned against executed, from every uploaded session"
        action={
          <div className="flex items-center gap-5">
            <HeaderCount value={total} label="Sessions" tone="text-sr-ink" />
            <HeaderCount value={asPlanned} label="As planned" tone="text-sr-green" />
            {flagged > 0 && <HeaderCount value={flagged} label="Missed clips" tone="text-sr-red" />}
          </div>
        }
      />

      {/* Filters */}
      <div className="rounded-xl border border-sr-line bg-white p-3">
        <div className="flex items-center gap-3 flex-wrap">
          {isDoctor && (
            <div className="flex items-center gap-2">
              <Building size={16} className="text-gray-400" />
              <select
                value={clinic}
                onChange={(e) => setClinic(e.target.value)}
                className="rounded-lg border border-sr-control bg-white px-3 py-2 text-sm text-sr-ink focus:border-sr-primary focus:outline-none focus:ring-2 focus:ring-sr-primary/20"
              >
                <option value="all">All Clinics</option>
                {clinicOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              onClick={() => setDay((d) => shiftDay(d, -1))}
              aria-label="Previous day"
              className="rounded-lg border border-sr-control bg-white p-2 text-sr-body hover:bg-sr-shelf"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="flex items-center gap-2 rounded-lg border border-sr-control bg-white px-3 py-2">
              <Calendar size={16} className="text-gray-400" />
              <input
                type="date"
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="border-0 bg-transparent p-0 text-sm text-sr-ink focus:outline-none"
              />
            </div>
            <button
              onClick={() => setDay((d) => shiftDay(d, 1))}
              aria-label="Next day"
              className="rounded-lg border border-sr-control bg-white p-2 text-sr-body hover:bg-sr-shelf"
            >
              <ChevronRight size={16} />
            </button>
            <button
              onClick={() => setDay(isoDay(today))}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                isToday ? 'bg-sr-primary-soft text-sr-primary-hover' : 'text-sr-primary hover:bg-sr-shelf'
              }`}
            >
              Today
            </button>
          </div>

          <select
            value={program}
            onChange={(e) => setProgram(e.target.value)}
            className="rounded-lg border border-sr-control bg-white px-3 py-2 text-sm text-sr-ink focus:border-sr-primary focus:outline-none focus:ring-2 focus:ring-sr-primary/20"
          >
            <option value="all">All Programs</option>
            {programOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          {isDoctor && (
            <select
              value={physio}
              onChange={(e) => setPhysio(e.target.value)}
              className="rounded-lg border border-sr-control bg-white px-3 py-2 text-sm text-sr-ink focus:border-sr-primary focus:outline-none focus:ring-2 focus:ring-sr-primary/20"
            >
              <option value="all">All Physiotherapists</option>
              {physioOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-sr-line bg-white">
        {flagged === 0 && total > 0 && (
          <div className="flex items-center gap-2 border-b border-sr-line bg-sr-green-soft px-4 py-2.5">
            <CheckCircle size={16} className="text-sr-green" />
            <span className="text-sm font-medium text-sr-green">All sessions executed as planned</span>
          </div>
        )}

        {loading ? (
          <SkeletonTable />
        ) : rows.length === 0 ? (
          <div className="p-12 text-center">
            <Activity size={40} className="mx-auto mb-3 text-sr-control" />
            <p className="text-sm text-sr-muted">No sessions for this day</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-sr-line">
                <tr>
                  {TABLE_HEADS.map((h, i) => (
                    <th
                      key={h}
                      className={`px-4 py-2.5 text-xs font-medium text-sr-muted ${
                        i >= 3 ? 'text-center' : 'text-left'
                      }`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sr-line">
                {rows.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => setReplayId(s.id)}
                    className={`cursor-pointer transition-colors hover:bg-sr-shelf ${
                      s.flagged ? 'bg-sr-red-soft/40' : ''
                    } ${replayId === s.id ? 'bg-sr-primary-soft ring-1 ring-inset ring-sr-primary/30' : ''}`}
                  >
                    <td className="px-4 py-4">
                      <div className="flex flex-col">
                        <span className="text-sm font-semibold text-sr-ink">{fmtDay(s.start)}</span>
                        <span className="flex items-center gap-1 text-xs text-sr-muted">
                          <Clock size={12} />
                          {fmtTime(s.start)}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <span className="rounded-full bg-sr-grey-soft px-2.5 py-1 text-xs font-medium text-sr-body">
                        {s.program}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <Avatar name={s.patient} />
                        <span className="text-sm font-semibold text-sr-ink">{s.patient}</span>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-center">
                      <span
                        className={`px-2 py-0.5 text-xs font-medium rounded-full ${
                          INTENSITY[s.plannedIntensity].color
                        }`}
                      >
                        {INTENSITY[s.plannedIntensity].label}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-center">
                      <span
                        className={`px-2 py-0.5 text-xs font-medium rounded-full ${
                          INTENSITY[s.executedIntensity].color
                        }`}
                      >
                        {INTENSITY[s.executedIntensity].label}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-center">
                      <span
                        className={`text-sm font-semibold ${
                          s.completionPct >= 90
                            ? 'text-sr-green'
                            : s.completionPct >= 70
                              ? 'text-sr-amber'
                              : 'text-sr-red'
                        }`}
                      >
                        {s.completedEx} / {s.totalEx}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-center">
                      {s.flagged ? (
                        <span className="text-red-500" title={flagReason(s)}>
                          <AlertTriangle size={18} />
                        </span>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {replay && <MotionReplayModal session={replay} onClose={() => setReplayId(null)} />}
    </div>
  );
}

function HeaderCount({ value, label, tone }: { value: number; label: string; tone: string }) {
  return (
    <div className="text-right">
      <p className={`text-xl font-bold leading-tight ${tone}`}>{value}</p>
      <p className="text-xs text-sr-muted">{label}</p>
    </div>
  );
}

function SkeletonTable() {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="border-b border-sr-line">
          <tr>
            {TABLE_HEADS.map((h, i) => (
              <th
                key={h}
                className={`px-4 py-2.5 text-xs font-medium text-sr-muted ${
                  i >= 3 ? 'text-center' : 'text-left'
                }`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-sr-line">
          {[...Array(4)].map((_, i) => (
            <tr key={i} className="animate-pulse">
              <td className="px-4 py-4">
                <div className="h-4 w-24 bg-sr-page rounded mb-1.5" />
                <div className="h-3 w-16 bg-sr-page rounded" />
              </td>
              <td className="px-4 py-4">
                <div className="h-5 w-24 bg-sr-page rounded-full" />
              </td>
              <td className="px-4 py-4">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 bg-sr-page rounded-full" />
                  <div className="h-4 w-28 bg-sr-page rounded" />
                </div>
              </td>
              {[0, 1, 2, 3].map((c) => (
                <td key={c} className="px-4 py-4">
                  <div className="h-4 w-12 bg-sr-page rounded mx-auto" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
