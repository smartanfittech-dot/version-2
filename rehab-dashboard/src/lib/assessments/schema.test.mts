// Requires Node >= 22.18 (native TypeScript stripping and --test globs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { awaitingPlan, closedAgain, completedAgain, day0Sent, onProgramIds, reopenedWith, resendDay0, type ConditionAssessment } from './schema.ts';

const squat = { exerciseId: 'sq', name: 'BW Squats', muscle: '', position: '', image: '', sets: 1, reps: 10 };
const sentDay0 = { date: '2026-12-17', exercises: [squat], uploadedAt: '2026-12-17T13:00:00Z', uploaded: [squat] };

const plan = { exercises: [{ ...squat, prescribedReps: 10, notes: '' }] };

test('a condition sent on Day 0 waits for its plan until the plan is done', () => {
  assert.equal(awaitingPlan({ status: 'draft', physicalExam: { day0: sentDay0 } }), true);
  assert.equal(awaitingPlan({ status: 'completed', physicalExam: { day0: sentDay0 } }), true);
  assert.equal(awaitingPlan({ status: 'completed', physicalExam: { day0: sentDay0 }, workoutPlan: { exercises: [] } }), true);
  assert.equal(awaitingPlan({ status: 'completed', physicalExam: { day0: sentDay0 }, workoutPlan: plan }), false);
});

test('a reopened condition waits for its plan again', () => {
  const reopened = { on: '2026-12-18', performed: ['sq'], planned: ['sq'] };
  assert.equal(awaitingPlan({ status: 'draft', reopened, physicalExam: { day0: sentDay0 }, workoutPlan: plan }), true);
});

test('a condition never sent is not waiting for a plan', () => {
  assert.equal(awaitingPlan({ status: 'draft', physicalExam: {} }), false);
  assert.equal(awaitingPlan({ status: 'draft', physicalExam: { day0: { ...sentDay0, uploadedAt: null, uploaded: undefined } } }), false);
});

const wall = { exerciseId: 'wp', name: 'Wall Pushups', muscle: '', position: '', image: '', sets: 1, reps: 8 };
const completed: ConditionAssessment = {
  id: 'c1', condition: 'ACL', injuredSide: 'left', injuredJoint: 'Knee', assessmentDate: '2026-12-17', status: 'completed',
  painAssessment: {}, painDiagram: [], treatmentPlan: {}, physicalExam: { day0: sentDay0 }, workoutPlan: plan,
};

test('a Send reopens a completed condition the assessment app way', () => {
  const patch = reopenedWith({ ...completed }, [squat, wall], '2026-12-18');
  assert.deepEqual(patch?.reopened, { on: '2026-12-18', performed: ['sq'], planned: ['sq'] });
  assert.equal(patch?.status, 'draft');
  const day0 = patch?.physicalExam?.day0;
  // Only the new pick; what was filmed stays as it was, and the date is the condition's.
  assert.deepEqual(day0?.exercises, [wall]);
  assert.deepEqual(day0?.uploaded, [squat]);
  assert.equal(day0?.uploadedAt, null);
  assert.equal(day0?.sentOnSave, true);
  assert.equal(day0?.date, '2026-12-17');
});

test('a Send of what a completed condition has already reopens nothing', () => {
  assert.equal(reopenedWith({ ...completed }, [squat], '2026-12-18'), null);
});

test('a reopened condition keeps its marker; a Send again replaces its picks', () => {
  const first = { ...completed, ...reopenedWith({ ...completed }, [wall], '2026-12-18') };
  const lunge = { ...wall, exerciseId: 'lu', name: 'Lunge' };
  const again = reopenedWith(first, [{ ...wall, reps: 12 }, lunge], '2026-12-19');
  assert.equal(again?.reopened?.on, '2026-12-18');
  assert.deepEqual(again?.physicalExam?.day0?.exercises.map((e) => [e.exerciseId, e.reps]), [['wp', 12], ['lu', 8]]);
  // Wall Pushups taken off, filmed since or not: it goes; what was filmed before it was reopened stays.
  const filmed = { ...first, physicalExam: { day0: { ...first.physicalExam.day0!, uploaded: [squat, wall] } } };
  const third = reopenedWith(filmed, [lunge], '2026-12-19');
  assert.deepEqual(third?.physicalExam?.day0?.exercises.map((e) => e.exerciseId), ['lu']);
  assert.deepEqual(third?.physicalExam?.day0?.uploaded?.map((e) => e.exerciseId), ['sq']);
});

test('a Send again is the new list: one taken off goes, filmed or not, and pain entered is kept', () => {
  const a = { ...squat, exerciseId: 'a', pain: 3 };
  const b = { ...squat, exerciseId: 'b' };
  const c = { ...squat, exerciseId: 'c' };
  const d = { ...squat, exerciseId: 'd' };
  const out = resendDay0([a, b, c], [{ ...a, pain: undefined, reps: 15 }, b, d]);
  assert.deepEqual(out.map((e) => e.exerciseId), ['a', 'b', 'd']);
  assert.equal(out[0].pain, 3);
  assert.equal(out[0].reps, 15);
});

test('a reopened condition: its new picks are on the app, its old plan on the Program', () => {
  const reopened = { ...completed, ...reopenedWith({ ...completed }, [wall], '2026-12-18') };
  assert.deepEqual(day0Sent(reopened).map((e) => e.exerciseId), ['sq', 'wp']);
  assert.deepEqual([...onProgramIds(reopened)], ['sq']);
  assert.deepEqual([...onProgramIds({ ...completed, status: 'draft' })], []);
});

test('a reopened condition with its new picks all taken off is completed again, as it was', () => {
  const reopened = { ...completed, ...reopenedWith({ ...completed }, [wall], '2026-12-18') };
  // Filmed and planned since it was reopened: both go.
  const since: ConditionAssessment = {
    ...reopened,
    physicalExam: { day0: { ...reopened.physicalExam.day0!, uploaded: [squat, wall] } },
    workoutPlan: { exercises: [...plan.exercises, { ...wall, prescribedReps: 8, notes: '' }] },
  };
  const back = { ...since, ...closedAgain(since) };
  assert.equal(back.status, 'completed');
  assert.equal(back.reopened, null);
  assert.deepEqual(back.physicalExam.day0?.exercises, []);
  assert.deepEqual(back.physicalExam.day0?.uploaded?.map((e) => e.exerciseId), ['sq']);
  assert.deepEqual(back.workoutPlan?.exercises?.map((e) => e.exerciseId), ['sq']);
  assert.equal(awaitingPlan(back), false);
});

test('a reopened condition completed again keeps what it sent as filmed on Day 0', () => {
  const reopened = { ...completed, ...reopenedWith({ ...completed }, [wall], '2026-12-18') };
  const rows = [...plan.exercises, { ...wall, prescribedReps: 8, notes: '', addedOn: '2026-12-18' }];
  const done = { ...reopened, status: 'completed' as const, ...completedAgain(reopened, rows) };
  assert.equal(done.reopened, null);
  assert.deepEqual(day0Sent(done).map((e) => e.exerciseId), ['sq', 'wp']);
  assert.deepEqual([...onProgramIds(done)], ['sq', 'wp']);
  assert.equal(awaitingPlan(done), false);
});

test('picks the assessment app saved are on the patient’s app before anything is filmed', () => {
  const picked = { date: '2026-12-17', exercises: [squat], uploadedAt: null, uploaded: [], sentOnSave: true };
  const fromApp = { status: 'draft' as const, physicalExam: { day0: picked } };
  assert.deepEqual(day0Sent(fromApp).map((e) => e.exerciseId), ['sq']);
  assert.equal(awaitingPlan(fromApp), true);
  // The dashboard's own Day 0: only what it sent.
  assert.deepEqual(day0Sent({ status: 'draft', physicalExam: { day0: { ...picked, sentOnSave: undefined } } }), []);
});
