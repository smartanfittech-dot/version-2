/**
 * One patient's recorded sessions, newest first - the Sessions tab of their page.
 *
 * The same records Session analysis reads, already scoped server-side to this
 * patient. Opening a session swaps the list for the motion replay, in the page
 * rather than over it, with a way back and a step to the neighbouring
 * sessions. Which session is open is the parent's, so the Overview tab can open
 * one too. Motion clips load for the sessions on screen, so executed reps fill
 * in after the rows appear.
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, ChevronLeft, ChevronRight, Clock } from '@/components/icons';
import {
  flagReason,
  fmtDay,
  fmtTime,
  loadSessionClips,
  sessionFromRecord,
  type ClipFacts,
  type SessionRecord,
} from '@/lib/sessions/model';
import MotionReplayModal from '@/components/sessions/MotionReplayModal';
import { DownloadSessionReportButton } from '@/components/reports/DownloadSessionReportButton';
import type { ConditionTag, SessionOwners } from '@/lib/rehab/conditionOwners';
import { ConditionChip, ConditionDot } from './ConditionChip';

/** Sessions shown before "Show more", so a long history does not load every clip at once. */
const PAGE = 10;

const OUTLINE =
  'inline-flex items-center gap-1 rounded-lg border border-sr-control bg-white px-3 py-1.5 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf disabled:opacity-40';

export function PatientSessions({
  records,
  conditions,
  owners,
  openId,
  onOpen,
  openAt = null,
}: {
  records: SessionRecord[];
  /** The patient's conditions, and which of them each session's exercises were for (`sessionOwners`). */
  conditions: ConditionTag[];
  owners: SessionOwners;
  /** The session showing in the replay, or null for the list. */
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** What a link asked to show first in the open session: an exercise, one of its sets (take stem), its Progress tab. */
  openAt?: { exercise: string | null; take: string | null; progress: boolean } | null;
}) {
  const [clips, setClips] = useState<Map<string, ClipFacts | null>>(() => new Map());
  const [shown, setShown] = useState(PAGE);
  /** The kind of session to show, by its `program` label; "all" for every kind. */
  const [filter, setFilter] = useState('all');

  /** Every kind of session actually present, in a fixed order, each with its count. */
  const kinds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of records) counts.set(r.program, (counts.get(r.program) ?? 0) + 1);
    const order = ['Assigned program', 'Initial assessment', 'General assessment', 'Unplanned session'];
    return order.filter((k) => counts.has(k)).map((k) => ({ label: k, count: counts.get(k)! }));
  }, [records]);

  /** The condition to show, or null for every session. */
  const [conditionId, setConditionId] = useState<string | null>(null);

  /** Each session's conditions, in the order they were added. */
  const tagsOf = useMemo(() => {
    const tags = new Map<string, ConditionTag[]>();
    for (const r of records) {
      const ids = new Set(Object.values(owners[r.id] ?? {}).flat());
      tags.set(r.id, conditions.filter((c) => ids.has(c.id)));
    }
    return tags;
  }, [records, conditions, owners]);
  /** The conditions some session was for, each with its count. */
  const byCondition = useMemo(
    () =>
      conditions
        .map((tag) => ({ tag, count: records.filter((r) => tagsOf.get(r.id)!.includes(tag)).length }))
        .filter((c) => c.count > 0),
    [conditions, records, tagsOf]
  );

  const filtered = useMemo(
    () =>
      records.filter(
        (r) =>
          (filter === 'all' || r.program === filter) &&
          (!conditionId || tagsOf.get(r.id)!.some((t) => t.id === conditionId))
      ),
    [records, filter, conditionId, tagsOf]
  );
  /** Apply a filter and start the list from its first page again. */
  const refilter = (next: () => void) => {
    next();
    setShown(PAGE);
  };
  /** Each record's place in the whole, unfiltered history - what the session number (#9, #8...) counts down from. */
  const numbering = useMemo(() => new Map(records.map((r, i) => [r.id, records.length - i])), [records]);

  const openIndex = openId ? filtered.findIndex((r) => r.id === openId) : -1;

  /** The list's page, plus the open session wherever it sits. */
  const onScreen = useMemo(() => {
    const page = filtered.slice(0, shown);
    const open = openIndex >= 0 ? filtered[openIndex] : null;
    return open && !page.includes(open) ? [...page, open] : page;
  }, [filtered, shown, openIndex]);

  useEffect(() => {
    let cancelled = false;
    loadSessionClips(onScreen).then((loaded) => {
      if (cancelled || loaded.size === 0) return;
      setClips((prev) => new Map([...prev, ...loaded]));
    });
    return () => {
      cancelled = true;
    };
  }, [onScreen]);

  const sessions = useMemo(() => onScreen.map((r) => sessionFromRecord(r, clips)), [onScreen, clips]);
  const open = openIndex >= 0 ? (sessions.find((s) => s.id === openId) ?? null) : null;

  if (open) {
    // The session's place in the whole history - stays the same number regardless of the filter.
    const number = numbering.get(open.id)!;
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => onOpen(null)} className={OUTLINE}>
            <ChevronLeft size={14} /> All sessions
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-sr-line bg-white px-3 py-1.5 text-xs font-semibold text-sr-body">
              Session {number} of {records.length} · {fmtDay(open.start)}, {fmtTime(open.start)}
            </span>
            <button
              type="button"
              onClick={() => onOpen(filtered[openIndex + 1].id)}
              disabled={openIndex + 1 >= filtered.length}
              className={OUTLINE}
            >
              <ChevronLeft size={14} /> Previous
            </button>
            <button
              type="button"
              onClick={() => onOpen(filtered[openIndex - 1].id)}
              disabled={openIndex === 0}
              className={OUTLINE}
            >
              Next <ChevronRight size={14} />
            </button>
            <DownloadSessionReportButton session={open} sessionNumber={number} className={OUTLINE} label="Download PDF" />
          </div>
        </div>
        {/* Keyed so stepping to another session starts the replay afresh. */}
        <MotionReplayModal
          key={open.id}
          session={open}
          onClose={() => onOpen(null)}
          inline
          sessionLabel={`session ${number}`}
          initialExercise={openAt?.exercise ?? null}
          initialTake={openAt?.take ?? null}
          initialPanel={openAt?.progress ? 'progress' : 'analytics'}
          exerciseConditions={Object.fromEntries(
            Object.entries(owners[open.id] ?? {}).map(([id, ids]) => [id, conditions.filter((c) => ids.includes(c.id))])
          )}
        />
      </div>
    );
  }

  return (
    <section className="overflow-hidden rounded-xl border border-sr-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-2 pt-4">
        <h2 className="text-[15px] font-semibold text-sr-ink">Sessions</h2>
        <span className="text-xs text-sr-muted">
          {filtered.length} of {records.length} recorded session{records.length === 1 ? '' : 's'}
        </span>
      </div>

      {(kinds.length > 1 || byCondition.length > 1) && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3">
          <Pill on={filter === 'all' && !conditionId} onClick={() =>
              refilter(() => {
                setFilter('all');
                setConditionId(null);
              })
            }>
            All ({records.length})
          </Pill>
          {byCondition.length > 1 &&
            byCondition.map(({ tag, count }) => (
              <Pill key={tag.id} on={conditionId === tag.id} onClick={() => refilter(() => setConditionId(conditionId === tag.id ? null : tag.id))}>
                <ConditionDot tag={tag} /> {tag.name} ({count})
              </Pill>
            ))}
          {byCondition.length > 1 && kinds.length > 1 && <span className="mx-1 h-4 w-px bg-sr-line" />}
          {kinds.length > 1 &&
            kinds.map((k) => (
              <Pill key={k.label} on={filter === k.label} onClick={() => refilter(() => setFilter(filter === k.label ? 'all' : k.label))}>
                {k.label} ({k.count})
              </Pill>
            ))}
        </div>
      )}

      {records.length === 0 ? (
        <div className="px-4 pb-8 pt-4 text-center">
          <Activity size={36} className="mx-auto mb-2 text-sr-control" />
          <p className="text-sm text-sr-muted">No sessions recorded yet.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="px-4 pb-8 pt-4 text-center">
          <Activity size={36} className="mx-auto mb-2 text-sr-control" />
          <p className="text-sm text-sr-muted">No sessions match.</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-sr-muted">
                  <th className="px-4 py-2.5 font-medium">Session</th>
                  <th className="px-3 py-2.5 font-medium">Date &amp; time</th>
                  <th className="px-3 py-2.5 font-medium">Program</th>
                  <th className="px-3 py-2.5 font-medium" title="The conditions whose plan or Day 0 the session's exercises were for.">
                    Conditions
                  </th>
                  <th className="px-3 py-2.5 text-center font-medium">Reps</th>
                  <th className="px-3 py-2.5 text-center font-medium">Exercises</th>
                  <th className="px-3 py-2.5 text-center font-medium">Flag</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {sessions.slice(0, shown).map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => onOpen(s.id)}
                    className={`cursor-pointer border-t border-sr-line transition-colors hover:bg-sr-shelf ${
                      s.flagged ? 'bg-sr-red-soft/40' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-semibold text-sr-ink">#{numbering.get(s.id)}</td>
                    <td className="px-3 py-3">
                      <span className="block font-semibold text-sr-ink">{fmtDay(s.start)}</span>
                      <span className="flex items-center gap-1 text-xs text-sr-muted">
                        <Clock size={12} />
                        {fmtTime(s.start)}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span className="rounded-full bg-sr-grey-soft px-2.5 py-1 text-xs font-medium text-sr-body">
                        {s.program}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {tagsOf.get(s.id)!.length ? (
                        <span className="flex flex-wrap gap-1">
                          {tagsOf.get(s.id)!.map((t) => (
                            <ConditionChip key={t.id} tag={t} />
                          ))}
                        </span>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center text-sr-ink">
                      {s.clipsLoaded ? (
                        `${s.executedLoad} of ${s.plannedLoad}`
                      ) : (
                        <span className="mx-auto block h-4 w-12 animate-pulse rounded bg-sr-page" />
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {s.clipsLoaded ? (
                        <span
                          className={`font-semibold ${
                            s.completionPct >= 90
                              ? 'text-sr-green'
                              : s.completionPct >= 70
                                ? 'text-sr-amber'
                                : 'text-sr-red'
                          }`}
                        >
                          {s.completedEx} / {s.totalEx}
                        </span>
                      ) : (
                        <span className="mx-auto block h-4 w-10 animate-pulse rounded bg-sr-page" />
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {/* A flag only means something against a prescribed program - an assessment
                          has no planned reps to deviate from, so it never shows one. */}
                      {s.program !== 'Assigned program' ? (
                        <span className="text-gray-300" title="Flags only apply to assigned-program sessions.">
                          —
                        </span>
                      ) : s.flagged ? (
                        <span className="mx-auto block w-fit text-sr-red" title={flagReason(s)}>
                          <AlertTriangle size={16} />
                        </span>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center gap-2">
                        <span className="text-sm font-semibold text-sr-primary">View motion</span>
                        <DownloadSessionReportButton
                          session={s}
                          sessionNumber={numbering.get(s.id)!}
                          className="inline-flex items-center gap-1 rounded-lg border border-sr-control bg-white px-2 py-1 text-xs font-semibold text-sr-ink transition-colors hover:bg-sr-shelf disabled:opacity-40"
                          label="PDF"
                        />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filtered.length > shown && (
            <div className="border-t border-sr-line px-4 py-3 text-center">
              <button
                type="button"
                onClick={() => setShown((n) => n + PAGE)}
                className="text-sm font-semibold text-sr-primary hover:underline"
              >
                Show more ({filtered.length - shown} older)
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
        on ? 'bg-sr-dark text-white' : 'bg-sr-grey-soft text-sr-body hover:bg-sr-shelf'
      }`}
    >
      {children}
    </button>
  );
}
