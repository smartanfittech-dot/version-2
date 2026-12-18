// Requires Node >= 22.18 (native TypeScript stripping and --test globs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayQueue } from './today.ts';
import type { CaseloadRow } from '@/lib/data/overview';

const row = (uid: string, extra: Partial<CaseloadRow> = {}) =>
  ({
    uid,
    conditions: ['ACL'],
    assessment: { appointmentId: 'f1', status: 'completed' },
    week: { done: 5, assigned: 5 },
    recentPain: null,
    ...extra,
  }) as CaseloadRow;
const pain = (score: number) => ({ score, parts: [], href: '' });
const uids = (rows: CaseloadRow[]) => rows.map((r) => r.uid);

test('pain first and worst first, then never assessed, then under 70% this week; each patient once', () => {
  const q = todayQueue([
    row('slipping', { week: { done: 2, assigned: 3 } }),
    row('pain8', { recentPain: pain(8), week: { done: 0, assigned: 3 } }),
    row('new', { assessment: null, conditions: [], week: { done: 0, assigned: 3 } }),
    row('booked', { assessment: { appointmentId: 'f2', status: 'pending' }, conditions: [] }),
    row('fine'),
    row('pain10', { recentPain: pain(10), assessment: null }),
    row('idle', { week: { done: 0, assigned: 4 } }),
    row('justEnough', { week: { done: 7, assigned: 10 } }),
    row('nothingThisWeek', { week: { done: 0, assigned: 0 } }),
  ]);
  assert.deepEqual(uids(q.pain), ['pain10', 'pain8']);
  assert.deepEqual(uids(q.assessment), ['new', 'booked']);
  assert.deepEqual(uids(q.plan), ['idle', 'slipping']);
});
