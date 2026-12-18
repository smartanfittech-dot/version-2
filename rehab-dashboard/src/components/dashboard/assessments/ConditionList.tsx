'use client';

/**
 * Edit form's first page: the patient's conditions, each with how far it has
 * got - not sent, sent with no plan yet, adding exercises, or planned. Opening one shows its
 * assessment so far; one never sent opens on its exercise picker.
 */

import { useEffect, useState } from 'react';
import { ChevronRight } from '@/components/icons';
import { day0Sent, type ConditionAssessment } from '@/lib/assessments/schema';
import type { SessionRecord } from '@/lib/sessions/records';
import { clock, recordingOf, takesOf } from './GeneralAssessmentResults';
import { useRefresh } from './useRefresh';
import { scheduleSummary } from './WorkoutPlanStep';

const SIDE_BADGE = { left: 'L', right: 'R', both: '⇄' } as const;
const SIDE_NAME = { left: 'Left', right: 'Right', both: 'Both sides' } as const;

/**
 * "Sent today, 17:05" or "Sent 12 Dec". The assessment app leaves
 * `uploadedAt` empty on what it sends, so then only the Day 0 date is known.
 */
function sentText(uploadedAt: string | null, date: string): string {
  const d = new Date(uploadedAt ?? `${date}T00:00:00`);
  if (d.toDateString() !== new Date().toDateString()) return `Sent ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
  return uploadedAt ? `Sent today, ${clock(uploadedAt)}` : 'Sent today';
}

function Progress({ condition, records }: { condition: ConditionAssessment; records: SessionRecord[] | undefined }) {
  const day0 = condition.physicalExam.day0;
  const sent = day0Sent(condition);
  if (!day0 || !sent.length) {
    return <span className="rounded-full bg-sr-grey-soft px-2 py-0.5 text-xs font-semibold text-sr-body">Not sent yet</span>;
  }
  const plan = condition.workoutPlan;
  const planned = plan?.exercises?.length && plan.schedule ? scheduleSummary(plan.schedule) : null;
  if (planned && condition.status === 'completed') {
    return (
      <>
        <span className="rounded-full bg-sr-green-soft px-2 py-0.5 text-xs font-semibold text-sr-green">
          Plan · {planned.days} day{planned.days === 1 ? '' : 's'}
        </span>
        <span className="text-xs text-sr-body">{planned.range}</span>
      </>
    );
  }
  const recorded = records ? sent.filter((e) => recordingOf(records, e.exerciseId)).length : null;
  return (
    <>
      <span className="rounded-full bg-sr-amber-soft px-2 py-0.5 text-xs font-semibold text-sr-amber">
        {condition.reopened ? 'Adding exercises' : planned ? 'Plan not done' : 'Plan not made'}
      </span>
      <span className="text-xs text-sr-body">
        {sentText(day0.uploadedAt, day0.date)} · {recorded === null ? 'checking…' : `${recorded} of ${sent.length} recorded`}
      </span>
      <span className="h-1 w-30 overflow-hidden rounded bg-sr-line">
        <span
          className="block h-full bg-sr-primary transition-all duration-500"
          style={{ width: `${recorded ? (100 * recorded) / sent.length : 0}%` }}
        />
      </span>
    </>
  );
}

function ConditionCard({
  condition,
  records,
  onOpen,
}: {
  condition: ConditionAssessment;
  records: SessionRecord[] | undefined;
  onOpen: () => void;
}) {
  const side = condition.injuredSide;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="group flex w-full items-center gap-4 rounded-2xl border-[1.5px] border-sr-line bg-white px-4.5 py-4 text-left transition-[border-color,background-color,box-shadow] hover:border-sr-primary hover:bg-sr-primary-soft/30 hover:shadow-[0_0_0_4px_var(--color-sr-primary-soft)]"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sr-primary-soft text-[15px] font-bold text-sr-primary-hover">
          {side ? SIDE_BADGE[side] : '?'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-bold text-sr-ink">{condition.condition}</span>
          <span className="block text-[13px] text-sr-muted">
            {[side && SIDE_NAME[side], condition.injuredJoint].filter(Boolean).join(' · ') || 'No side chosen'}
          </span>
        </span>
        <span className="flex w-56 shrink-0 flex-col items-end gap-1.5">
          <Progress condition={condition} records={records} />
        </span>
        <ChevronRight size={18} className="shrink-0 text-sr-muted transition-transform group-hover:translate-x-1 group-hover:text-sr-primary" />
      </button>
    </li>
  );
}

/** What the patient recorded on `c`'s Day 0 that can be its takes; undefined while loading. */
function takesOfDay(byDate: Map<string, SessionRecord[]>, c: ConditionAssessment) {
  const day = c.physicalExam.day0 && byDate.get(c.physicalExam.day0.date);
  return day && takesOf(day, c.id, c.physicalExam.day0?.onboardingSessionIds);
}

export default function ConditionList({
  patientUid,
  conditions,
  onOpen,
  onLoadRecords,
}: {
  patientUid: string;
  conditions: ConditionAssessment[];
  onOpen: (condition: ConditionAssessment) => void;
  onLoadRecords: (patientUid: string, dates: string[]) => Promise<{ ok: boolean; byDate: Record<string, SessionRecord[]> }>;
}) {
  /** What the patient recorded on each Day 0 date the conditions have. */
  const [records, setRecords] = useState<Map<string, SessionRecord[]>>(() => new Map());
  const dates = [
    ...new Set(
      conditions.flatMap((c) => (c.physicalExam.day0 && day0Sent(c).length ? [c.physicalExam.day0.date] : []))
    ),
  ];
  const datesKey = dates.join(',');
  const tick = useRefresh(!!datesKey);

  useEffect(() => {
    let cancelled = false;
    if (!datesKey) return;
    onLoadRecords(patientUid, datesKey.split(',')).then(
      (r) => !cancelled && r.ok && setRecords(new Map(Object.entries(r.byDate)))
    );
    return () => {
      cancelled = true;
    };
  }, [patientUid, datesKey, onLoadRecords, tick]);

  return (
    <ul className="flex flex-col gap-3">
      {conditions.map((c) => (
        <ConditionCard
          key={c.id}
          condition={c}
          records={takesOfDay(records, c)}
          onOpen={() => onOpen(c)}
        />
      ))}
    </ul>
  );
}
