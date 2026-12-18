// Requires Node >= 22.18 (native TypeScript stripping and --test globs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { painRisk, painText, worstPain } from './painRisk.ts';

test('6 and above is at risk, 1-5 moderate, 0 good', () => {
  assert.equal(painRisk({ score: 10, reported: true }), 'At risk');
  assert.equal(painRisk({ score: 6, reported: true }), 'At risk');
  assert.equal(painRisk({ score: 5, reported: true }), 'Moderate');
  assert.equal(painRisk({ score: 1, reported: true }), 'Moderate');
  assert.equal(painRisk({ score: 0, reported: false }), 'Good');
  assert.equal(painRisk({ score: null, reported: false }), 'Good');
  assert.equal(painRisk(null), 'Good');
});

test('pain ticked without a score is moderate: reported, not rated', () => {
  assert.equal(painRisk({ score: null, reported: true }), 'Moderate');
  assert.equal(painText({ score: null, reported: true }), 'Pain reported');
});

test('a session is as bad as its worst take', () => {
  const pain = worstPain([
    { pain: false, painScore: null },
    { pain: true, painScore: 4 },
    null,
    { pain: true, painScore: 10 },
  ]);
  assert.deepEqual(pain, { score: 10, reported: true });
  assert.equal(painText(pain), 'Pain 10/10');
  assert.equal(painText(worstPain([{ pain: false, painScore: null }])), 'No pain');
});
