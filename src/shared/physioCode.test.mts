// Requires Node >= 22.18 (native TypeScript stripping and --test globs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatPhysioCode,
  normalisePhysioCode,
  canonicalPhysioCode,
  isPhysioCode,
  nextFreePhysioNumber,
  physioCodeNumber,
} from './physioCode.ts';

test('formats with at least three digits', () => {
  assert.equal(formatPhysioCode(1), 'SMA-REHAB-001');
  assert.equal(formatPhysioCode(42), 'SMA-REHAB-042');
  assert.equal(formatPhysioCode(999), 'SMA-REHAB-999');
  assert.equal(formatPhysioCode(1000), 'SMA-REHAB-1000');
});

test('normalising strips case, spaces and hyphens', () => {
  assert.equal(normalisePhysioCode('  sma-rehab-001 '), 'SMAREHAB001');
  assert.equal(normalisePhysioCode('sma rehab 001'), 'SMAREHAB001');
});

// Review Focus 2: people retype codes off paper.
test('canonicalises retyped codes back to the document id', () => {
  for (const input of [
    'SMA-REHAB-001',
    'sma-rehab-001',
    'sma rehab 001',
    'SMAREHAB001',
    'SMA-REHAB-1',
    'SMA-REHAB-0001',
  ]) {
    assert.equal(canonicalPhysioCode(input), 'SMA-REHAB-001', input);
  }
  assert.equal(canonicalPhysioCode('SMA-REHAB-1000'), 'SMA-REHAB-1000');
});

test('rejects anything that is not a physio code', () => {
  for (const input of ['', 'K7Q2MX', 'SMA-REHAB-', 'SMA-REHAB-ABC', 'REHAB-001']) {
    assert.equal(canonicalPhysioCode(input), null, input);
    assert.equal(isPhysioCode(input), false, input);
  }
  assert.equal(isPhysioCode('sma rehab 1'), true);
});

test('the next code skips every number already used, wherever it is recorded', () => {
  // Counter at 2, but 002 is already on a physio and 001 is on two: issue 003.
  assert.equal(nextFreePhysioNumber(2, ['SMA-REHAB-001', 'SMA-REHAB-001', 'SMA-REHAB-002']), 3);
  // Numbers only go up: a gap below the highest code is not reused.
  assert.equal(nextFreePhysioNumber(1, ['SMA-REHAB-001', 'SMA-REHAB-005']), 6);
  // A counter ahead of every code is trusted.
  assert.equal(nextFreePhysioNumber(9, ['SMA-REHAB-002']), 9);
  // Nothing issued yet, or a missing counter: start at 001.
  assert.equal(nextFreePhysioNumber(0, []), 1);
  // Other code shapes (the six-character workspace codes) do not count.
  assert.equal(nextFreePhysioNumber(1, ['K7Q2MX', '']), 1);
});

test('physioCodeNumber reads the number back out of a code', () => {
  assert.equal(physioCodeNumber('SMA-REHAB-007'), 7);
  assert.equal(physioCodeNumber('SMA-REHAB-1000'), 1000);
  assert.equal(physioCodeNumber('K7Q2MX'), null);
});
