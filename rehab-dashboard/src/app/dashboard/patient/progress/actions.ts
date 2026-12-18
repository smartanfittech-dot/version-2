'use server';

import { requireRole } from '@/lib/data/scope';
import { weeklyProgress, type WeeklyProgressReport } from '@/lib/rehab/weeklyProgress';

/** The signed-in patient's own report for another week; the week switcher's data. */
export async function loadWeeklyProgressAction(weekOffset: number): Promise<WeeklyProgressReport> {
  const user = await requireRole('patient');
  return weeklyProgress(user.uid, weekOffset);
}
