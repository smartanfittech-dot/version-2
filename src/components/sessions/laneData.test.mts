import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnalysisCheck, AnalysisTimeline, ClipAnalysis } from '@/lib/sessions/analysis';
import { laneData, runsOf } from './laneData.ts';

/** A clip whose checks and per-frame columns agree, as the pipeline writes them. */
const clip = (constraints: Partial<AnalysisCheck>[], timeline: AnalysisTimeline | null): ClipAnalysis =>
  ({
    exercise: 'squat',
    fps: 30,
    frameCount: timeline?.frame?.length ?? 0,
    summary: {
      frame_count: timeline?.frame?.length ?? 0,
      mean_score: 0,
      min_score: 0,
      clean_frames: 0,
      metrics: {},
      constraints,
    },
    report: {},
    thresholds: {},
    timeline,
  }) as ClipAnalysis;

const frames = (n: number) => Array.from({ length: n }, (_, i) => i);

test('splits violations into the tier that owns the check', () => {
  const { lanes, frameCount, hasData } = laneData(
    clip(
      [
        { key: 'knee_valgus', tier: 'need' },
        { key: 'trunk_lean', tier: 'good' },
        { key: 'tempo', tier: 'extra' },
      ],
      {
        frame: frames(4),
        time_s: [0, 0.03, 0.06, 0.1],
        form_score: [90, 80, 70, 95],
        knee_valgus_violated: [0, 1, 1, 0],
        trunk_lean_violated: [0, 0, 1, 0],
        tempo_violated: [1, 0, 0, 0],
      }
    )
  );

  assert.equal(frameCount, 4);
  assert.equal(hasData, true);
  assert.deepEqual(lanes.need, [false, true, true, false]);
  assert.deepEqual(lanes.good, [false, false, true, false]);
  assert.deepEqual(lanes.extra, [true, false, false, false]);
});

test('ORs every check sharing a tier into one lane', () => {
  const { lanes } = laneData(
    clip(
      [
        { key: 'a', tier: 'need' },
        { key: 'b', tier: 'need' },
      ],
      {
        frame: frames(3),
        time_s: [0, 0.03, 0.06],
        form_score: [0, 0, 0],
        a_violated: [1, 0, 0],
        b_violated: [0, 0, 1],
      }
    )
  );

  assert.deepEqual(lanes.need, [true, false, true]);
});

test('keeps violations on the first and last frame', () => {
  const { lanes } = laneData(
    clip([{ key: 'a', tier: 'need' }], {
      frame: frames(3),
      time_s: [0, 0.03, 0.06],
      form_score: [0, 0, 0],
      a_violated: [1, 0, 1],
    })
  );

  assert.deepEqual(lanes.need, [true, false, true]);
  assert.deepEqual(runsOf(lanes.need), [
    [0, 1],
    [2, 3],
  ]);
});

test('a check with no column is skipped, not read as clean', () => {
  // `hasData` stays false: nothing was actually measured per frame, so the
  // track must not claim three clean lanes.
  const { lanes, hasData } = laneData(
    clip([{ key: 'never_evaluated', tier: 'need' }], {
      frame: frames(2),
      time_s: [0, 0.03],
      form_score: [100, 100],
    })
  );

  assert.equal(hasData, false);
  assert.deepEqual(lanes.need, [false, false]);
});

test('a column longer than the frame list does not overrun the lane', () => {
  const { lanes, frameCount } = laneData(
    clip([{ key: 'a', tier: 'need' }], {
      frame: frames(2),
      time_s: [0, 0.03],
      form_score: [0, 0],
      a_violated: [1, 1, 1, 1],
    })
  );

  assert.equal(frameCount, 2);
  assert.equal(lanes.need.length, 2);
});

test('clips with no analysis or no timeline yield empty lanes', () => {
  for (const input of [null, clip([], null)]) {
    const { frameCount, hasData, lanes } = laneData(input);
    assert.equal(frameCount, 0);
    assert.equal(hasData, false);
    assert.deepEqual(lanes, { need: [], good: [], extra: [] });
  }
});

test('runsOf collapses adjacent frames into one run', () => {
  assert.deepEqual(runsOf([false, true, true, true, false, true]), [
    [1, 4],
    [5, 6],
  ]);
  assert.deepEqual(runsOf([]), []);
  assert.deepEqual(runsOf([false, false]), []);
  assert.deepEqual(runsOf([true, true]), [[0, 2]]);
});
