// Requires Node >= 22.18 (native TypeScript stripping and --test globs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestReadings, buildSeries, clipReadings, formatMetric, metricOf, signedMetric, weekSpan, type ProgressSession } from './progress.ts';
import type { ClipDisplay, DisplayCard } from './display.ts';

function card(series: string, unit: string, value: number | null, bend: boolean | null = true): DisplayCard {
  return { label: series, unit, note: '', value, dp: 0, overlay: 'arc', loop: false, series, live: '', frame: 0, start: 0, end: 0,
    playStart: 0, playEnd: 0, joints: [[], []], panelJoint: -1, panel: -1, arc: bend == null ? null : { bend }, shapes: [] };
}

function clip(knee: number[], cards: DisplayCard[] = [card('knee', 'deg', 1)], valid = knee.map(() => true)): ClipDisplay {
  return { version: 2, fps: 10, rows: knee.length, side: [], tracks: { knee: { value: knee, valid, dp: 0 } }, cards, figure: 0,
    figureTracks: [], panels: [], points: [] };
}

const ramp = (peak: number) => [...Array.from({ length: 12 }, (_, i) => i * 5), peak, peak, peak - 1, 20];

test('a clip keeps the deepest knee bend held over three rows, not a one-row spike', () => {
  const spike = [...Array.from({ length: 12 }, () => 40), 90, 40, 40];
  assert.equal(clipReadings(clip(spike)).knee?.value, 40);
  assert.equal(clipReadings(clip(ramp(108))).knee?.value, 107);
});

test('a clip gives nothing with too few valid rows, a joint angle, or no knee figure card', () => {
  const few = ramp(100).map((_, i) => i < 4);
  assert.deepEqual(clipReadings(clip(ramp(100), undefined, few)), {});
  assert.deepEqual(clipReadings(clip(ramp(100), [card('knee', 'deg', 1, false)])), {});
  assert.deepEqual(clipReadings(clip(ramp(100), [card('ankle', 'deg', 1)])), {});
  // No arc to say: a median over 120 reads as the joint angle.
  assert.deepEqual(clipReadings(clip(Array(15).fill(170), [card('knee', 'deg', 1, null)])), {});
});

test('heel, hip and ankle come from the first card of each, on clips whose knee counts', () => {
  const r = clipReadings(clip(ramp(90), [card('knee', 'deg', 1), card('heel', 'cm', 5), card('heel', 'cm', 9), card('hip', 'deg', 70), card('hip', 'cm', 3)]));
  assert.deepEqual(r, { knee: { value: 89, dp: 0 }, heel: { value: 5, dp: 0 }, hip: { value: 70, dp: 0 } });
});

test('a session keeps its best clip per reading', () => {
  const r = bestReadings([{ knee: { value: 80, dp: 0 }, heel: { value: 6, dp: 0 } }, { knee: { value: 95, dp: 0 } }]);
  assert.deepEqual(r, { knee: { value: 95, dp: 0 }, heel: { value: 6, dp: 0 } });
});

const s = (id: string, start: string, knee: number, kind: ProgressSession['kind'] = 'session'): ProgressSession => ({
  id, start, kind, readings: { knee: { value: knee, dp: 0 } } });

test('Day 0 is the best of the first initial-assessment day; weeks start the day after and average their days', () => {
  const series = buildSeries([
    s('a', '2026-11-09T10:00:00', 60, 'initial'),
    s('b', '2026-11-09T11:00:00', 62, 'initial'),
    s('old', '2026-11-01T10:00:00', 20),
    s('c', '2026-11-10T10:00:00', 64),
    s('d', '2026-11-10T18:00:00', 69),
    s('e', '2026-11-12T10:00:00', 70),
    s('f', '2026-12-10T10:00:00', 108),
  ], 'knee')!;
  assert.equal(series.day0?.value, 62);
  assert.deepEqual(series.start, { value: 62, isDay0: true });
  assert.deepEqual(series.weeks.map((w) => [w.label, w.value]), [['Wk 1', 69], ['Wk 5', 108]]);
  // 10 Nov averages 64 and 69 to 67, the week 67 and 70 to 69: halves round away from zero.
  assert.deepEqual(series.weeks[0].days.map((d) => d.value), [67, 70]);
  assert.equal(series.weeks[0].best, 70);
  assert.equal(weekSpan(series.weeks[1]), '8–14 Dec');
});

test('without an initial assessment there is no Day 0, and week 1 starts on the first session', () => {
  const series = buildSeries([s('a', '2026-12-03T10:00:00', 90), s('b', '2026-12-10T10:00:00', 95)], 'knee')!;
  assert.equal(series.day0, null);
  assert.deepEqual(series.start, { value: 90, isDay0: false });
  assert.deepEqual(series.weeks.map((w) => w.label), ['Wk 1', 'Wk 2']);
  assert.equal(buildSeries([s('a', '2026-12-03T10:00:00', 90)], 'heel'), null);
});

test('numbers print as the app prints them', () => {
  const deg = metricOf('knee', 0);
  const cm = metricOf('heel', 1);
  assert.equal(signedMetric(deg, 46), '+46°');
  assert.equal(signedMetric(deg, -3), '−3°');
  assert.equal(formatMetric(cm, 43), '4.3 cm');
});
