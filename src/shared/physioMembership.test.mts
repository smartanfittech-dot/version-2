// Requires Node >= 22.18 (native TypeScript stripping and --test globs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPhysioPatient, isReminderMember, mergeAccess, currentPhysioUid } from './physioMembership.ts';

const link = (physio_uid: string, status: number, access?: string) => ({ physio_uid, status, access });

test('an approved practice-code entry is membership, with no physio_uid', () => {
  const patient = { physios: [link('P', 0)], physio_uids: ['P'] };
  assert.equal(isPhysioPatient(patient, 'P'), true);
  assert.equal(currentPhysioUid(patient), 'P');
});

test('pending and rejected entries are not membership', () => {
  assert.equal(isPhysioPatient({ physios: [link('P', 2)] }, 'P'), false);
  assert.equal(isPhysioPatient({ physios: [link('P', -1)] }, 'P'), false);
  assert.equal(currentPhysioUid({ physios: [link('P', 2)] }), null);
});

test('a legacy patient with physio_uid and no entry is on the caseload', () => {
  const patient = { physio_uid: 'P' };
  assert.equal(isPhysioPatient(patient, 'P'), true);
  assert.equal(isPhysioPatient(patient, 'Q'), false);
  assert.equal(currentPhysioUid(patient), 'P');
});

test('physio_uid with a pending entry for the same physio is not membership', () => {
  assert.equal(isPhysioPatient({ physio_uid: 'P', physios: [link('P', 2)] }, 'P'), false);
});

test('patients approved before this change, with both fields, still count', () => {
  const patient = { physio_uid: 'P', physios: [link('P', 0)] };
  assert.equal(isPhysioPatient(patient, 'P'), true);
});

test('a doctor reassignment in physio_uid wins over an older approval', () => {
  const patient = { physio_uid: 'Q', physios: [link('P', 0)] };
  assert.equal(isPhysioPatient(patient, 'P'), false);
  assert.equal(isPhysioPatient(patient, 'Q'), true);
  assert.equal(currentPhysioUid(patient), 'Q');
});

test('physio_uid set to null is a deliberate unassignment', () => {
  const patient = { physio_uid: null, physios: [link('P', 0)] };
  assert.equal(isPhysioPatient(patient, 'P'), false);
  assert.equal(currentPhysioUid(patient), null);
});

test('an empty uid matches nobody', () => {
  assert.equal(isPhysioPatient({ physios: [link('', 0)] }, ''), false);
});

test('reminder-only access is not caseload membership', () => {
  const patient = { physios: [link('P', 0, 'reminder')] };
  assert.equal(isPhysioPatient(patient, 'P'), false);
  assert.equal(isReminderMember(patient, 'P'), true);
});

test('full access is caseload membership but not Reminder', () => {
  const patient = { physios: [link('P', 0, 'full')] };
  assert.equal(isPhysioPatient(patient, 'P'), true);
  assert.equal(isReminderMember(patient, 'P'), false);
});

test('both access is membership on both sides', () => {
  const patient = { physios: [link('P', 0, 'both')] };
  assert.equal(isPhysioPatient(patient, 'P'), true);
  assert.equal(isReminderMember(patient, 'P'), true);
});

test('no access field predates the feature and means full only', () => {
  const patient = { physios: [link('P', 0)] };
  assert.equal(isPhysioPatient(patient, 'P'), true);
  assert.equal(isReminderMember(patient, 'P'), false);
});

test('mergeAccess combines full and reminder into both', () => {
  assert.equal(mergeAccess(undefined, 'full'), 'full');
  assert.equal(mergeAccess('full', 'full'), 'full');
  assert.equal(mergeAccess('full', 'reminder'), 'both');
  assert.equal(mergeAccess('reminder', 'full'), 'both');
  assert.equal(mergeAccess('both', 'reminder'), 'both');
});
