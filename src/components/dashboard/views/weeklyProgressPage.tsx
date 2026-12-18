/**
 * Client wrapper for the patient's own Weekly Progress page - holds the
 * current week's report in state so the week switcher can swap it out without
 * a full page reload, and refetches through the server action rather than
 * trusting anything computed in the browser.
 */

'use client';

import { useState, useTransition } from 'react';
import { WeeklyProgressView } from './weeklyProgress';
import { loadWeeklyProgressAction } from '@/app/dashboard/patient/progress/actions';
import type { WeeklyProgressReport } from '@/lib/rehab/weeklyProgress';
import type { ExerciseProgressReport } from '@/lib/rehab/exerciseProgress';

export function WeeklyProgressPage({
  patientName,
  initialReport,
  exerciseReport,
  initialWeekOffset,
}: {
  patientName: string;
  initialReport: WeeklyProgressReport;
  /** Doesn't change with the week switcher - it covers the exercise's whole history. */
  exerciseReport?: ExerciseProgressReport;
  initialWeekOffset: number;
}) {
  const [report, setReport] = useState(initialReport);
  const [weekOffset, setWeekOffset] = useState(initialWeekOffset);
  const [pending, startTransition] = useTransition();

  const navigate = (dir: -1 | 1) => {
    const next = weekOffset + dir;
    startTransition(async () => {
      const result = await loadWeeklyProgressAction(next);
      setWeekOffset(next);
      setReport(result);
    });
  };

  return (
    <WeeklyProgressView
      patientName={patientName}
      report={report}
      exerciseReport={exerciseReport}
      onNavigateWeek={navigate}
      navigating={pending}
    />
  );
}
