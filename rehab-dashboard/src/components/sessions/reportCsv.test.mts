import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AnalysisCheck, ClipAnalysis } from '@/lib/sessions/analysis';
import { csvCell, reportCsv, reportFilename } from './reportCsv.ts';

const analysis = (constraints: Partial<AnalysisCheck>[]): ClipAnalysis =>
  ({
    exercise: 'squat',
    fps: 30,
    frameCount: 10,
    summary: {
      frame_count: 10,
      mean_score: 0,
      min_score: 0,
      clean_frames: 0,
      metrics: {},
      constraints,
    },
    report: {},
    thresholds: {},
    timeline: null,
  }) as ClipAnalysis;

test('always writes a header row, even with no checks', () => {
  const csv = reportCsv(analysis([]));
  assert.equal(csv, 'Check,Group,Tier,Violated frames,Total frames,Violation %,Worst,Unit,Limit,Message\r\n');
  assert.equal(reportCsv(null), csv);
});

test('orders checks worst first and names the tier in the reviewer\'s words', () => {
  const csv = reportCsv(
    analysis([
      { key: 'a', group: 'sagittal', tier: 'good', violated_frames: 1, total_frames: 10, worst: 3, unit: 'deg', limit: '<5', message: 'mild', violation_pct: 10 },
      { key: 'b', group: 'frontal', tier: 'need', violated_frames: 8, total_frames: 10, worst: 9, unit: 'deg', limit: '<5', message: 'bad', violation_pct: 80 },
    ])
  );
  const [, first, second] = csv.trim().split('\r\n');

  assert.match(first, /^b,frontal,Must correct,8,10,80\.0,9,deg,<5,bad$/);
  assert.match(second, /^a,sagittal,Monitor,1,10,10\.0,3,deg,<5,mild$/);
});

test('escapes commas, quotes and newlines', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('one\ntwo'), '"one\ntwo"');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');
  assert.equal(csvCell(0), '0');
});

test('a message with a comma stays one field', () => {
  const csv = reportCsv(
    analysis([
      { key: 'k', group: 'g', tier: 'need', violated_frames: 1, total_frames: 2, worst: 1, unit: '', limit: '', message: 'Knee past toes, both sides', violation_pct: 50 },
    ])
  );
  assert.match(csv, /,"Knee past toes, both sides"\r\n$/);
});

test('non-finite numbers are left blank rather than written as NaN', () => {
  const csv = reportCsv(
    analysis([
      { key: 'k', group: 'g', tier: 'need', violated_frames: 0, total_frames: 0, worst: NaN, unit: '', limit: '', message: '', violation_pct: NaN },
    ])
  );
  assert.ok(!csv.includes('NaN'), 'no NaN in the export');
});

test('filenames are slugged and never empty', () => {
  assert.equal(reportFilename('Priya Nair', 'Side Lying Leg Raise'), 'priya-nair-side-lying-leg-raise-report.csv');
  assert.equal(reportFilename('  ', ''), 'patient-clip-report.csv');
});
