/**
 * Who the Today page lists, in the order the physio should get to them. It
 * looks back one week, nothing older. Each patient appears once, under the
 * first group they fall in:
 *
 *   1. pain: a set scored 8 or more on their last two session days this week, worst first
 *   2. assessment: on the caseload but never assessed
 *   3. plan: under 70% of the last 7 days' assigned sessions done, least done first
 */

import type { CaseloadRow } from '@/lib/data/overview';

/** No condition recorded yet: no form, or only one booked from the calendar and never filled. */
export const needsAssessment = (r: CaseloadRow) =>
  !r.assessment || (!r.conditions.length && (r.assessment.status === 'pending' || r.assessment.status === 'submitted'));

/** Share of the last 7 days' assigned sessions done, 0-100; null when none was assigned. */
export const weekRate = ({ week }: CaseloadRow) =>
  week.assigned ? Math.min(100, Math.round((week.done / week.assigned) * 100)) : null;

const notFollowing = (r: CaseloadRow) => {
  const rate = weekRate(r);
  return rate !== null && rate < 70;
};

export function todayQueue(rows: CaseloadRow[]) {
  const pain = rows.filter((r) => r.recentPain).sort((a, b) => b.recentPain!.score - a.recentPain!.score);
  const rest = rows.filter((r) => !r.recentPain);
  const assessment = rest.filter(needsAssessment);
  const plan = rest
    .filter((r) => !needsAssessment(r) && notFollowing(r))
    .sort((a, b) => weekRate(a)! - weekRate(b)!);
  return { pain, assessment, plan };
}
