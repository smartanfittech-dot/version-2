// Requires Node >= 22.18 (native TypeScript stripping and --test globs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { angleRails, clinical, figureJointKeys, figureValue, railScale, readingAt, keySide, sideKey } from './angles.ts';
import type { ClipDisplay } from './display.ts';

const track = (name: string, bend = true, below = '') => ({ name, bend, below });

function take(tracks: Record<string, number[]>, bend: Record<string, boolean> = {}): ClipDisplay {
  const names = Object.keys(tracks);
  return {
    version: 2,
    fps: 10,
    rows: tracks[names[0]].length,
    side: [],
    tracks: Object.fromEntries(
      names.map((n) => [n, { value: tracks[n], valid: tracks[n].map(() => true), dp: 0 }])
    ),
    cards: [],
    figure: -1,
    figureTracks: names.map((n) => track(n, bend[n] ?? true)),
    panels: [],
    points: [],
  };
}

test('a bend keeps its corrected number; near straight reads Neutral', () => {
  assert.deepEqual(clinical(track('left_knee'), 102), { movement: 'Flexion', degrees: 102 });
  assert.deepEqual(clinical(track('left_knee'), 3), { movement: 'Neutral', degrees: 3 });
});

test('an angle at the joint reads as 180 minus it', () => {
  assert.deepEqual(clinical(track('right_hip', false), 95), { movement: 'Flexion', degrees: 85 });
});

test('a signed hip below 0 is extension; abduction keeps the phone word', () => {
  assert.deepEqual(clinical(track('left_hip_flexion', true, 'extension'), -12), { movement: 'Extension', degrees: 12 });
  assert.deepEqual(clinical(track('left_hip_flexion', false, 'contraction'), -170), { movement: 'Extension', degrees: 10 });
  assert.deepEqual(clinical(track('right_hip_abduction', false, 'adduction'), -20), { movement: 'Adduction', degrees: 20 });
  assert.deepEqual(clinical(track('right_hip_abduction', false, 'adduction'), 30), { movement: 'Abduction', degrees: 30 });
});

test('the ankle reads from the shin square to the foot', () => {
  assert.deepEqual(clinical(track('left_ankle', false), 75), { movement: 'Dorsiflexion', degrees: 15 });
  assert.deepEqual(clinical(track('left_ankle', false), 120), { movement: 'Plantarflexion', degrees: 30 });
});

test('one take: both legs, in the file order', () => {
  const d = take({ left_knee: [3, 102], left_hip: [2, 69], right_knee: [12, 12], right_hip: [2, 2] });
  const rails = angleRails(d, d);
  assert.deepEqual(rails.map((r) => r.key), ['knee', 'hip']);
  assert.deepEqual(readingAt(rails[0].left, 1), { movement: 'Flexion', degrees: 102 });
  assert.deepEqual(readingAt(rails[0].right, 1), { movement: 'Flexion', degrees: 12 });
  assert.deepEqual(rails[0].left?.span, { min: 3, max: 102 });
});

test('left vs right: each column reads only its own take', () => {
  const l = take({ left_knee: [3, 102], right_knee: [12, 12] });
  const r = take({ left_knee: [8, 8], right_knee: [7, 84] });
  const [knee] = angleRails(l, r);
  assert.equal(readingAt(knee.left, 1)?.degrees, 102);
  assert.equal(readingAt(knee.right, 1)?.degrees, 84);
});

test('a row past the end reads the last; the bar is the typical reach or further', () => {
  const d = take({ left_knee: [10, 150] });
  const [knee] = angleRails(d, d);
  assert.equal(readingAt(knee.left, 99)?.degrees, 150);
  assert.equal(railScale(knee), 150);
  assert.equal(railScale(angleRails(take({ left_knee: [10, 20] }), null)[0]), 135);
});

test('a clip from before figure tracks has no rails', () => {
  const d = { ...take({ knee: [10] }), figureTracks: [] };
  assert.deepEqual(angleRails(d, d), []);
});

test("a clicked joint reads the phone's corrected number; a joint with no track reads none", () => {
  const d = take({ left_knee: [3, 102], left_hip_abduction: [5, 30], right_hip_flexion: [-12, 40] });
  assert.equal(figureValue(d, 'kneeL', 1), 102);
  assert.equal(figureValue(d, 'kneeL', 99), 102);
  assert.equal(figureValue(d, 'hipR', 0), -12);
  assert.equal(figureValue(d, 'hipL', 1), null);
  assert.equal(figureValue(d, 'elbowL', 0), null);
  assert.deepEqual(figureJointKeys(d), ['kneeL', 'hipL', 'hipR']);
});

test('sideKey and keySide turn a joint and side into the rig key and back', () => {
  assert.equal(sideKey('knee', 'left'), 'kneeL');
  assert.deepEqual(keySide('hipR'), { joint: 'hip', side: 'right' });
  assert.equal(keySide('spine'), null);
});
