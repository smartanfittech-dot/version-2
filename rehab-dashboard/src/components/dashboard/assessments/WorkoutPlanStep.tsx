'use client';

/**
 * A condition's workout plan, the initial assessment's last step: the
 * exercises, each with reps or a hold, sets and a note, and the days they go
 * on the patient's Program - from a start date, on chosen weekdays, for some
 * weeks, in the morning, the evening or both.
 */

import { day0Sent, type ConditionAssessment, type Day0Exercise, type WorkoutPlanExercise } from '@/lib/assessments/schema';
import {
  MAX_SCHEDULE_WEEKS,
  PLAN_SLOTS,
  WEEKDAY_LABELS,
  normaliseSchedule,
  scheduleDates,
  type PlanSlot,
  type ProgramSchedule,
} from '@/shared/programSchedule';
import { Stepper, type Picked, type Range } from './ExercisePick';
import GeneralAssessmentPicker, { Chip, type CatalogueExercise } from './GeneralAssessmentPicker';

const WEEKS: Range = { min: 1, max: MAX_SCHEDULE_WEEKS, step: 1, unit: 'weeks', label: 'Weeks' };
const LABEL = 'flex flex-col gap-1 text-xs font-semibold text-sr-muted';

const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const shortDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function toPlanExercise(p: Picked): WorkoutPlanExercise {
  return {
    exerciseId: p.exerciseId,
    name: p.name,
    muscle: p.muscle,
    position: p.position,
    image: p.image,
    sets: p.sets,
    prescribedReps: p.reps,
    useReps: p.useReps,
    useTime: p.useTime,
    timeLimit: p.timeLimit ?? null,
    notes: p.notes ?? '',
  };
}

const fromPlanExercise = (e: WorkoutPlanExercise): Picked => ({ ...e, reps: e.prescribedReps });

/**
 * Where a sent condition's plan starts: the one saved, with a reopened
 * condition's new picks after it; else Day 0's exercises from the day after
 * it - Mon, Wed, Fri mornings for 4 weeks.
 */
export function planStart(c: ConditionAssessment, date: string): { picks: Picked[]; schedule: ProgramSchedule } {
  const plan = c.workoutPlan;
  const rows = (plan?.exercises ?? []).map(fromPlanExercise);
  const notInPlan = day0Sent(c).filter((e) => !rows.some((r) => r.exerciseId === e.exerciseId));
  const picked = c.reopened ? notInPlan.filter((e) => !c.reopened?.performed.includes(e.exerciseId)) : [];
  return {
    picks: rows.length ? [...rows, ...picked] : notInPlan,
    schedule: normaliseSchedule(plan?.schedule) ?? { startDate: nextDay(date), days: [0, 2, 4], weeks: 4, slots: ['morning'] },
  };
}

/** A plan left for the physical exam: its exercises and days, and what Day 0 had then. */
export interface PlanDraft {
  picks: Picked[];
  schedule: ProgramSchedule;
  day0Ids: Set<string>;
}

/** A plan back from the physical exam, with what was sent there added at the dose it was sent. */
export function resumePlan(draft: PlanDraft, sent: Day0Exercise[]): { picks: Picked[]; schedule: ProgramSchedule } {
  const inPlan = new Set(draft.picks.map((p) => p.exerciseId));
  const added = sent.filter((e) => !draft.day0Ids.has(e.exerciseId) && !inPlan.has(e.exerciseId));
  return { picks: [...draft.picks, ...added], schedule: draft.schedule };
}

/** How many days the plan lands on, and which: "Mon, Wed, Fri mornings", "18 Dec → 13 Jan". Null when it lands on none. */
export function scheduleSummary(schedule: ProgramSchedule): { days: number; when: string; range: string } | null {
  const valid = normaliseSchedule(schedule);
  const dates = valid ? scheduleDates(valid) : [];
  if (!valid || !dates.length) return null;
  const slots = (valid.slots ?? ['morning']).map((s) => `${s}s`).join(' and ');
  const days = valid.days.map((d) => WEEKDAY_LABELS[d]).join(', ');
  return { days: dates.length, when: `${days} ${slots}`, range: `${shortDate(dates[0])} → ${shortDate(dates[dates.length - 1])}` };
}

function PlanSchedule({ schedule, onChange }: { schedule: ProgramSchedule; onChange: (s: ProgramSchedule) => void }) {
  const set = (patch: Partial<ProgramSchedule>) => onChange({ ...schedule, ...patch });
  const slots = schedule.slots ?? ['morning'];
  const toggleDay = (day: number) =>
    set({ days: schedule.days.includes(day) ? schedule.days.filter((d) => d !== day) : [...schedule.days, day].sort((a, b) => a - b) });
  /** Morning, evening or both - never neither. */
  const toggleSlot = (slot: PlanSlot) => {
    const next = slots.includes(slot) ? slots.filter((s) => s !== slot) : [...slots, slot];
    if (next.length) set({ slots: PLAN_SLOTS.map((s) => s.value).filter((v) => next.includes(v)) });
  };
  const summary = scheduleSummary(schedule);
  return (
    <div className="mt-4 flex flex-col gap-3 rounded-xl bg-sr-shelf px-4 py-3.5">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className={LABEL}>
          Starts
          <input
            type="date"
            value={schedule.startDate}
            onChange={(e) => set({ startDate: e.target.value })}
            className="rounded-lg border border-sr-line bg-white px-2.5 py-1.5 text-sm font-medium text-sr-ink focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
          />
        </label>
        <div className={LABEL}>
          For
          <div className="flex h-9 items-center">
            <Stepper range={WEEKS} value={schedule.weeks} onValue={(weeks) => set({ weeks })} />
          </div>
        </div>
        <div className={LABEL} role="group" aria-label="Days of the week">
          Days
          <div className="flex h-9 items-center gap-1">
            {WEEKDAY_LABELS.map((label, day) => (
              <Chip key={label} on={schedule.days.includes(day)} onClick={() => toggleDay(day)}>
                {label}
              </Chip>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className={LABEL} role="group" aria-label="Session">
          Session
          <div className="flex h-9 items-center gap-1">
            {PLAN_SLOTS.map(({ value, label }) => (
              <Chip key={value} on={slots.includes(value)} onClick={() => toggleSlot(value)}>
                {label}
              </Chip>
            ))}
          </div>
        </div>
        <p className="pb-2 text-[13px] text-sr-body" role="status">
          {summary ? (
            <>
              <b className="text-sr-primary-hover">
                {summary.days} program day{summary.days === 1 ? '' : 's'}
              </b>{' '}
              · {summary.when} · {summary.range}
            </>
          ) : (
            <span className="text-sr-red">Choose a start date and at least one day.</span>
          )}
        </p>
      </div>
    </div>
  );
}

/** A completed plan's days, which stay as they are. */
function FixedSchedule({ schedule }: { schedule: ProgramSchedule }) {
  const summary = scheduleSummary(schedule);
  return (
    <p className="mt-4 rounded-xl bg-sr-shelf px-4 py-3 text-[13px] text-sr-body">
      {summary ? (
        <>
          <b className="text-sr-ink">
            {summary.days} program day{summary.days === 1 ? '' : 's'}
          </b>{' '}
          · {summary.when} · {summary.range}
        </>
      ) : (
        'No program days.'
      )}
    </p>
  );
}

export default function WorkoutPlanStep({
  firstName,
  catalogue,
  picks,
  day0Ids,
  onProgram,
  schedule,
  onSchedule,
  onToggle,
  onDose,
}: {
  firstName: string;
  catalogue: CatalogueExercise[];
  picks: Picked[];
  /** The exercises sent on Day 0, marked in the lists. */
  day0Ids: Set<string>;
  /** A completed plan's exercises, on the Program already; empty for a plan not yet done. Its days are then kept too. */
  onProgram: Set<string>;
  schedule: ProgramSchedule;
  onSchedule: (s: ProgramSchedule) => void;
  onToggle: (exercise: CatalogueExercise) => void;
  onDose: (exerciseId: string, dose: Partial<Picked>) => void;
}) {
  const done = onProgram.size > 0;
  return (
    <div>
      <h3 className="text-base font-bold text-sr-ink">Workout plan</h3>
      <p className="text-[13px] text-sr-muted">
        {done
          ? `This plan is on ${firstName}’s Program: its exercises and days stay as they are. Anything new is filmed in the physical exam first, and Done puts it on the Program from tomorrow.`
          : `It starts with what ${firstName} was sent on Day 0. Anything else is filmed in the physical exam first. Choose the days; Done puts it on ${firstName}’s Program.`}
      </p>
      {done ? <FixedSchedule schedule={schedule} /> : <PlanSchedule schedule={schedule} onChange={onSchedule} />}
      <GeneralAssessmentPicker plan catalogue={catalogue} picks={picks} sentIds={day0Ids} locked={onProgram} onToggle={onToggle} onDose={onDose} />
    </div>
  );
}
