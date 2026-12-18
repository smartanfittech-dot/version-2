// Requires Node >= 22.18 (native TypeScript stripping and --test globs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adherenceLine,
  caseloadSummary,
  lastTwoDaysPain,
  painAverage,
  type Adherence,
  type PainSession,
  type PainSet,
} from './summary.ts';

const TODAY = '2026-12-17';
const BASE = '/dashboard/physio/patients/p1';

const onTrack: Adherence = {
  status: 'On track',
  done: 10,
  assigned: 12,
  upcoming: 4,
  sessionsDone: 20,
  sessionsAssigned: 24,
  lastSession: '2026-12-16',
};

let n = 0;
const set = (score: number | null, pain = true, extra: Partial<PainSet> = {}): PainSet => ({
  stem: '17',
  exerciseId: '17',
  exercise: 'Single Leg Balance',
  pain,
  score,
  at: `2026-12-01T00:00:${String(n++).padStart(2, '0')}Z`,
  ...extra,
});
const session = (id: string, day: string, sets: PainSet[]): PainSession => ({ id, day, sets });
const summary = (sessions: PainSession[], adherence = onTrack) => caseloadSummary('p1', TODAY, adherence, sessions);
type Summary = ReturnType<typeof summary>;
const lineText = (l: Summary['lines'][number]) => l.parts.map((p) => p.text).join('');
const texts = (s: Summary) => s.lines.map(lineText);
/** The first line: the most serious. */
const text = (s: Summary) => lineText(s.lines[0]);
const href = (s: Summary) => s.lines[0].href;
const painPart = (s: Summary) => s.lines[0].parts.find((p) => p.pain)?.text;

test('a session average counts no pain as 0 and leaves out pain with no score, as the patient app does', () => {
  assert.deepEqual(painAverage([set(8), set(null, false), set(null)]), { average: 4, counted: 2 });
  assert.deepEqual(painAverage([set(null)]), { average: null, counted: 0 });
  assert.deepEqual(painAverage([set(9, false)]), { average: 0, counted: 1 });
});

test('a set above 7 is an alert; 7 is not', () => {
  // A second set keeps the session average at 6 or under, so only the set rule is in play.
  const at = (score: number) => summary([session('s1', '2026-12-16', [set(score, true, { stem: '17_2' }), set(null, false)])]);
  assert.equal(at(7).tone, 'calm');
  const s = at(7.1);
  assert.equal(s.tone, 'pain');
  assert.equal(text(s), 'Pain 7.1/10 · Single Leg Balance, set 2 · 16 Dec');
  assert.equal(painPart(s), '7.1/10');
  assert.equal(href(s), `${BASE}?session=s1&exercise=17&take=17_2`);
  assert.deepEqual(texts(s).slice(1), ['On track: 10 of 12 sessions']);
});

test('a session averaging above 6 is an alert; 6 is not', () => {
  assert.equal(summary([session('s1', '2026-12-16', [set(6), set(6)])]).tone, 'calm');
  const s = summary([session('s1', '2026-12-16', [set(6), set(6.2)])]);
  assert.equal(s.tone, 'pain');
  assert.equal(text(s), 'Session pain avg 6.1/10 · 16 Dec');
  assert.equal(href(s), `${BASE}?session=s1`);
});

test('of several painful sessions, only the latest is shown', () => {
  const s = summary([session('old', '2026-12-10', [set(7)]), session('new', '2026-12-15', [set(6.5)])]);
  assert.deepEqual(texts(s), ['Session pain avg 6.5/10 · 15 Dec', 'On track: 10 of 12 sessions']);
});

test('the worst set is shown, and the latest of equals', () => {
  const s = summary([
    session('a', '2026-12-12', [set(9, true, { stem: '3', exerciseId: '3', exercise: 'BW Squats' }), set(0, false), set(0, false)]),
    session('b', '2026-12-14', [set(9, true, { stem: '5_2', exerciseId: '5', exercise: 'High Knee Bent' }), set(0, false), set(0, false)]),
    session('c', '2026-12-16', [set(8), set(0, false), set(0, false)]),
  ]);
  assert.equal(text(s), 'Pain 9/10 · High Knee Bent, set 2 · 14 Dec');
  assert.equal(href(s), `${BASE}?session=b&exercise=5&take=5_2`);
  assert.equal(s.lines.length, 2);
});

test('two weeks both averaging above 7 come first, linking to the worst set with its progress open; each pain rule then has its line', () => {
  const s = summary([
    session('w2', '2026-12-08', [set(7.2), set(10, true, { stem: '19', exerciseId: '19', exercise: 'Weight Shifts' })]),
    session('w1', '2026-12-15', [set(7.6)]),
  ]);
  assert.equal(s.tone, 'pain');
  assert.equal(text(s), 'Pain avg 8.3/10 for 2 weeks');
  assert.equal(painPart(s), '8.3/10');
  assert.equal(href(s), `${BASE}?session=w2&exercise=19&take=19&panel=progress`);
  assert.deepEqual(texts(s), [
    'Pain avg 8.3/10 for 2 weeks',
    'Pain 10/10 · Weight Shifts, set 1 · 8 Dec',
    'Session pain avg 7.6/10 · 15 Dec',
    'On track: 10 of 12 sessions',
  ]);
  assert.deepEqual(s.lines.map((l) => l.tone), ['pain', 'pain', 'pain', 'calm']);
});

test('two weeks need both weeks above 7, each with a scored set', () => {
  const week2 = session('w2', '2026-12-08', [set(8)]);
  assert.match(text(summary([week2, session('w1', '2026-12-15', [set(7)])])), /^Pain 8\/10/);
  assert.match(text(summary([week2, session('w1', '2026-12-15', [set(null)])])), /^Pain 8\/10/);
  assert.match(text(summary([session('w2', '2026-12-08', [set(7.1)]), session('w1', '2026-12-15', [set(7.1)])])), /^Pain avg 7.1/);
});

test('pain older than 14 days is not counted', () => {
  assert.equal(summary([session('old', '2026-12-03', [set(10)])]).tone, 'calm');
  assert.equal(summary([session('edge', '2026-12-04', [set(10)])]).tone, 'pain');
});

test('pain comes first and not exercising has its own line under it', () => {
  const behind: Adherence = { ...onTrack, status: 'Needs attention', done: 2, assigned: 12 };
  const s = summary([session('s1', '2026-12-16', [set(6.5)])], behind);
  assert.equal(s.tone, 'pain');
  assert.deepEqual(texts(s), ['Session pain avg 6.5/10 · 16 Dec', '2 of 12 sessions done in 2 weeks']);
  assert.deepEqual(s.lines.map((l) => l.tone), ['pain', 'attention']);
});

test('not exercising is an attention line linking to the patient', () => {
  const s = summary([], { ...onTrack, status: 'Needs attention', done: 0, assigned: 6, lastSession: '2026-12-01' });
  assert.equal(s.tone, 'attention');
  assert.deepEqual(texts(s), ['No session in 16 days']);
  assert.equal(href(s), BASE);
});

test('each adherence status reads as a plain line', () => {
  const line = (a: Partial<Adherence>) => adherenceLine({ ...onTrack, ...a }, TODAY);
  assert.deepEqual(line({ status: 'New' }), { tone: 'calm', text: 'New: no plan yet' });
  assert.deepEqual(line({ status: 'Completed' }), { tone: 'calm', text: 'Plan finished' });
  assert.deepEqual(line({}), { tone: 'calm', text: 'On track: 10 of 12 sessions' });
  assert.deepEqual(line({ assigned: 0, upcoming: 1 }), { tone: 'calm', text: 'On track: 1 session ahead' });
  assert.deepEqual(line({ status: 'Off schedule', done: 6 }), { tone: 'calm', text: 'Slipping: 6 of 12 sessions' });
  assert.deepEqual(line({ status: 'Not improving' }), { tone: 'calm', text: 'Fewer sessions than last fortnight' });
  const attention = (a: Partial<Adherence>) => line({ status: 'Needs attention', ...a }).text;
  assert.equal(attention({ done: 3 }), '3 of 12 sessions done in 2 weeks');
  assert.equal(attention({ done: 0, lastSession: '2026-12-11' }), 'No session in 6 days');
  assert.equal(attention({ done: 0, lastSession: null }), 'No sessions yet');
  assert.equal(attention({ assigned: 0, sessionsDone: 5, sessionsAssigned: 20 }), 'Plan ended: 5 of 20 sessions done');
});

test('a calm row says its adherence line and links to the patient', () => {
  const s = summary([session('s1', '2026-12-16', [set(3)])]);
  assert.deepEqual(s, { tone: 'calm', lines: [{ tone: 'calm', parts: [{ text: 'On track: 10 of 12 sessions' }], href: BASE }] });
});

test('Today: the worst set of 8 or more on the last two session days, however many sessions a day', () => {
  const recent = lastTwoDaysPain('p1', [
    session('a', '2026-12-10', [set(10)]),
    session('b', '2026-12-14', [set(3)]),
    session('c', '2026-12-16', [set(8, true, { stem: '17_2' })]),
    session('d', '2026-12-16', [set(4)]),
  ]);
  assert.equal(recent?.score, 8);
  assert.equal(recent?.href, `${BASE}?session=c&exercise=17&take=17_2`);
  assert.equal(recent?.parts.map((p) => p.text).join(''), 'Pain 8/10 · Single Leg Balance, set 2 · 16 Dec');
});

test('Today: a 7, an unticked 9 or a 10 three session days back is not listed', () => {
  assert.equal(lastTwoDaysPain('p1', [session('a', '2026-12-16', [set(7), set(9, false)])]), null);
  const older = [session('a', '2026-12-01', [set(10)]), session('b', '2026-12-05', []), session('c', '2026-12-09', [set(2)])];
  assert.equal(lastTwoDaysPain('p1', older), null);
});
