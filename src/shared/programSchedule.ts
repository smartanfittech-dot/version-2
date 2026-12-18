/**
 * When a first assessment's workout plan lands in the Program: which weekdays,
 * from which date, for how many weeks.
 *
 * Shared by the assessment form (to preview the days) and the server (to write
 * them), so the physio is shown exactly the dates that get assigned.
 *
 * Weekdays are 0 = Monday ... 6 = Sunday, matching the Program planner's week.
 * Dates are plain YYYY-MM-DD and the arithmetic is done in UTC, so no timezone
 * can shift a day.
 */

/** The sessions a plan can be done in. Afternoon exists in the Program too, but is not offered here. */
export type PlanSlot = 'morning' | 'evening';

export const PLAN_SLOTS: { value: PlanSlot; label: string }[] = [
  { value: 'morning', label: 'Morning' },
  { value: 'evening', label: 'Evening' },
];

export interface ProgramSchedule {
  /** First day the plan may start, YYYY-MM-DD. */
  startDate: string;
  /** Weekdays to train on, 0 = Monday ... 6 = Sunday. */
  days: number[];
  /** How many weeks the plan runs, counted from `startDate`. */
  weeks: number;
  /**
   * Which session(s) of each day the exercises go in - morning, evening or
   * both, each getting the full list. Absent on schedules saved before it
   * existed, which read as morning only.
   */
  slots?: PlanSlot[];
}

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export const MAX_SCHEDULE_WEEKS = 12;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A sensible spread of weekdays for each frequency in the assessment's dropdown. */
const DAYS_FOR_FREQUENCY: Record<string, number[]> = {
  '2x per week': [0, 3],
  '3x per week': [0, 2, 4],
  '4x per week': [0, 1, 3, 4],
  '5x per week': [0, 1, 2, 3, 4],
  '6x per week': [0, 1, 2, 3, 4, 5],
  'Every day': [0, 1, 2, 3, 4, 5, 6],
};

export function daysForFrequency(frequency: string | undefined): number[] | null {
  return (frequency && DAYS_FOR_FREQUENCY[frequency]) || null;
}

/** The frequency label that matches a set of days, or '' when it matches none. */
export function frequencyForDays(days: number[]): string {
  const key = [...days].sort((a, b) => a - b).join(',');
  for (const [label, d] of Object.entries(DAYS_FOR_FREQUENCY)) {
    if (d.join(',') === key) return label;
  }
  return days.length === 7 ? 'Every day' : days.length ? `${days.length}x per week` : '';
}

function parse(date: string): Date | null {
  if (!DATE_PATTERN.test(date)) return null;
  const d = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function format(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Monday-based weekday of a UTC date. */
function weekday(d: Date): number {
  return (d.getUTCDay() + 6) % 7;
}

/**
 * Cleans a schedule from the client: drops bad weekdays, clamps the weeks.
 * Null when it cannot produce a single date.
 */
export function normaliseSchedule(input: Partial<ProgramSchedule> | undefined | null): ProgramSchedule | null {
  if (!input || typeof input.startDate !== 'string' || !parse(input.startDate)) return null;
  const days = [...new Set((Array.isArray(input.days) ? input.days : []).filter(
    (d): d is number => Number.isInteger(d) && d >= 0 && d <= 6
  ))].sort((a, b) => a - b);
  if (!days.length) return null;
  const weeks = Math.max(1, Math.min(MAX_SCHEDULE_WEEKS, Math.round(Number(input.weeks) || 1)));
  const slots = PLAN_SLOTS.map((s) => s.value).filter((v) => Array.isArray(input.slots) && input.slots.includes(v));
  return { startDate: input.startDate, days, weeks, slots: slots.length ? slots : ['morning'] };
}

/** Every date the schedule covers, in order. */
export function scheduleDates(schedule: ProgramSchedule): string[] {
  const start = parse(schedule.startDate);
  if (!start) return [];
  const wanted = new Set(schedule.days);
  const out: string[] = [];
  for (let i = 0; i < schedule.weeks * 7; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    if (wanted.has(weekday(d))) out.push(format(d));
  }
  return out;
}
