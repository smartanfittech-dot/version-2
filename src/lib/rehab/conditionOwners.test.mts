// Requires Node >= 22.18 (native TypeScript stripping and --test globs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conditionTags, sessionOwners, type OwnedSession } from './conditionOwners.ts';
import type { ConditionAssessment } from '../assessments/schema.ts';

const plan = (id: string, name: string, exerciseIds: string[], days: number[], extra: Partial<ConditionAssessment> = {}) =>
  ({
    id,
    condition: name,
    injuredSide: null,
    injuredJoint: null,
    assessmentDate: '2026-12-17',
    status: 'completed',
    painAssessment: {},
    painDiagram: [],
    physicalExam: {},
    treatmentPlan: {},
    workoutPlan: {
      exercises: exerciseIds.map((exerciseId) => ({ exerciseId })),
      schedule: { startDate: '2026-12-17', days, weeks: 4, slots: ['morning', 'evening'] },
    },
    ...extra,
  }) as unknown as ConditionAssessment;

// As Shaaaaaaaa's: Anke every day, Meniscus Monday to Saturday; Single Leg Balance (17) on both.
const anke = plan('anke', 'Anke', ['19', '17'], [0, 1, 2, 3, 4, 5, 6]);
const meniscus = plan('men', 'Meniscus', ['17', '21', '27'], [0, 1, 2, 3, 4, 5]);

const session = (day: string, exerciseIds: string[], extra: Partial<OwnedSession> = {}): OwnedSession => ({
  id: 's',
  sessionId: 's',
  day,
  kind: 'session',
  assessmentId: null,
  inClinic: false,
  exerciseIds,
  ...extra,
});
const owners = (s: OwnedSession, conditions = [anke, meniscus]) => sessionOwners([s], conditions).s;

test('a programme exercise belongs to the plans that prescribe it that day; one on both plans to both', () => {
  // 18 Dec 2026 is a Friday.
  assert.deepEqual(owners(session('2026-12-18', ['17', '19', '21'])), { 17: ['anke', 'men'], 19: ['anke'], 21: ['men'] });
});

test('on a day only one plan trains, a shared exercise is that plan’s', () => {
  // 20 Dec 2026 is a Sunday: Meniscus rests.
  assert.deepEqual(owners(session('2026-12-20', ['17'])), { 17: ['anke'] });
});

test('moved by hand to a day its plan rests, an exercise stays its plan’s; outside every plan, it is no one’s', () => {
  assert.deepEqual(owners(session('2026-12-20', ['21'])), { 21: ['men'] });
  assert.deepEqual(owners(session('2027-01-20', ['21'])), {});
  assert.deepEqual(owners(session('2026-12-18', ['99'])), {});
});

test('a draft condition’s plan is not on the programme', () => {
  const draft = plan('d', 'Draft', ['21'], [0, 1, 2, 3, 4, 5, 6], { status: 'draft' });
  assert.deepEqual(owners(session('2026-12-18', ['21']), [draft]), {});
});

test('an initial assessment take: its tag, its clinic listing, or the Day 0 that sent it', () => {
  const day0 = (ids: string[], clinic: string[] = []) => ({
    physicalExam: { day0: { exercises: ids.map((exerciseId) => ({ exerciseId })), uploaded: ids.map((exerciseId) => ({ exerciseId })), onboardingSessionIds: clinic } },
  });
  const a = plan('anke', 'Anke', [], [0], day0(['17'], ['clinic-1']) as Partial<ConditionAssessment>);
  const m = plan('men', 'Meniscus', [], [0], day0(['17', '27']) as Partial<ConditionAssessment>);
  const take = (extra: Partial<OwnedSession>) => owners(session('2026-12-17', ['17', '27'], { kind: 'initial', ...extra }), [a, m]);
  assert.deepEqual(take({ assessmentId: 'men' }), { 17: ['men'], 27: ['men'] });
  assert.deepEqual(take({ inClinic: true, sessionId: 'clinic-1' }), { 17: ['anke'], 27: ['anke'] });
  assert.deepEqual(take({}), { 17: ['anke', 'men'], 27: ['men'] });
});

test('a general assessment is about no condition', () => {
  assert.deepEqual(owners(session('2026-12-18', ['17'], { kind: 'general' })), {});
});

test('tags keep the order the conditions were added in', () => {
  assert.deepEqual(conditionTags([anke, meniscus]), [
    { id: 'anke', name: 'Anke', tone: 0 },
    { id: 'men', name: 'Meniscus', tone: 1 },
  ]);
});
