/**
 * Which of a patient's conditions each exercise of a session was for.
 *
 * A Program row does not say whose it is, so this is worked out the way the
 * patient app splits its Home by injury (injury_programmes.dart, `_ownersOf`):
 * an exercise belongs to every condition whose plan prescribes it that day,
 * or failing that to every condition whose plan has it and runs that day. An
 * exercise on two plans is one row, done once, and counts for both. One on no
 * plan was added by hand in the planner and belongs to none.
 *
 * Initial assessment takes say it themselves: a patient's take carries its
 * condition (`assessment_id`), and a clinic take is listed in its condition's
 * `onboardingSessionIds`. An older, untagged take belongs to the conditions
 * that sent that exercise on Day 0. A general assessment is about no condition.
 */

import { day0Sent, isRecord, type ConditionAssessment } from '../assessments/schema.ts';
import { normaliseSchedule, scheduleDates } from '../../shared/programSchedule.ts';

/** A condition as the Sessions tab names it; `tone` picks its colour. */
export interface ConditionTag {
  id: string;
  name: string;
  tone: number;
}

/** What `sessionOwners` reads of a session. */
export interface OwnedSession {
  id: string;
  sessionId: string;
  /** YYYY-MM-DD it was done. */
  day: string;
  kind: 'session' | 'initial' | 'general';
  assessmentId: string | null;
  inClinic: boolean;
  exerciseIds: string[];
}

/** For each session id, each exercise id's condition ids; an exercise for none is left out. */
export type SessionOwners = Record<string, Record<string, string[]>>;

interface Plan {
  id: string;
  first: string;
  last: string;
  days: Set<string>;
  exercises: Set<string>;
}

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function planOf(c: ConditionAssessment): Plan | null {
  const schedule = normaliseSchedule(c.workoutPlan?.schedule);
  if (!isRecord(c) || !schedule) return null;
  return {
    id: c.id,
    first: schedule.startDate,
    last: addDays(schedule.startDate, schedule.weeks * 7 - 1),
    days: new Set(scheduleDates(schedule)),
    exercises: new Set((c.workoutPlan?.exercises ?? []).map((e) => e.exerciseId)),
  };
}

/** The plans prescribing `exerciseId` on `day`, or failing that those that have it and run that day. */
function planOwners(exerciseId: string, day: string, plans: Plan[]): string[] {
  const running = plans.filter((p) => p.exercises.has(exerciseId) && p.first <= day && day <= p.last);
  const due = running.filter((p) => p.days.has(day));
  return (due.length ? due : running).map((p) => p.id);
}

/** An initial assessment take's conditions: its tag, its clinic listing, or Day 0's exercises. */
function day0Owners(s: OwnedSession, exerciseId: string, conditions: ConditionAssessment[]): string[] {
  if (s.inClinic) {
    return conditions.filter((c) => c.physicalExam.day0?.onboardingSessionIds?.includes(s.sessionId)).map((c) => c.id);
  }
  if (s.assessmentId) return conditions.some((c) => c.id === s.assessmentId) ? [s.assessmentId] : [];
  return conditions.filter((c) => day0Sent(c).some((e) => e.exerciseId === exerciseId)).map((c) => c.id);
}

export function sessionOwners(sessions: OwnedSession[], conditions: ConditionAssessment[]): SessionOwners {
  const plans = conditions.map(planOf).filter((p): p is Plan => p !== null);
  const ownersOf = (s: OwnedSession, exerciseId: string) =>
    s.kind === 'general' ? [] : s.kind === 'initial' ? day0Owners(s, exerciseId, conditions) : planOwners(exerciseId, s.day, plans);
  return Object.fromEntries(
    sessions.map((s) => [
      s.id,
      Object.fromEntries(s.exerciseIds.map((id) => [id, ownersOf(s, id)] as const).filter(([, owners]) => owners.length)),
    ])
  );
}

/** The patient's conditions as tags, in the order they were added; each keeps its colour. */
export const conditionTags = (conditions: ConditionAssessment[]): ConditionTag[] =>
  conditions.map((c, i) => ({ id: c.id, name: c.condition.trim() || c.injuredJoint || 'Condition', tone: i }));
