/**
 * Enhanced Patient Overview
 *
 * Main container component for the enhanced patient detail page.
 * Displays:
 * - Progress alerts
 * - Week-over-week comparison table
 * - Progress chart
 * - Program phase card
 */

'use client';

import React from 'react';
import type { PatientMetrics, ProgressComparisonRow, ProgressChartData } from '@/types/patient-metrics';
import { WeeklyComparisonTable } from './WeeklyComparisonTable';
import { ProgressChart } from './ProgressChart';
import { ProgressAlerts } from './ProgressAlerts';
import { ProgramPhaseCard } from './ProgramPhaseCard';
import { Panel } from '@/components/dashboard/widgets';
import { TrendingUp, Activity } from '@/components/icons';

interface PatientOverviewEnhancedProps {
  metrics: PatientMetrics;
  onDismissAlert?: (alertIndex: number) => void;
}

export function PatientOverviewEnhanced({ metrics, onDismissAlert }: PatientOverviewEnhancedProps) {
  // Prepare data for components
  const comparisonRows = prepareComparisonData(metrics);
  const chartData = prepareChartData(metrics);

  return (
    <div className="space-y-6">
      {/* Progress Alerts */}
      {metrics.alerts.length > 0 && (
        <ProgressAlerts alerts={metrics.alerts} onDismiss={(_, index) => onDismissAlert?.(index)} />
      )}

      {/* Top Row: Comparison Table & Phase Card */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Week-over-week comparison */}
        <div className="lg:col-span-2">
          <Panel
            title="This week against last week"
            subtitle={`Week ${getCurrentWeekNumber(metrics)} vs week ${getCurrentWeekNumber(metrics) - 1} · captured automatically`}
            icon={TrendingUp}
          >
            <div className="p-4">
              <WeeklyComparisonTable
                rows={comparisonRows}
                currentWeekLabel={`Week ${getCurrentWeekNumber(metrics)}`}
                previousWeekLabel={`Week ${getCurrentWeekNumber(metrics) - 1}`}
              />
            </div>
          </Panel>
        </div>

        {/* Program Phase */}
        <div>
          <ProgramPhaseCard phase={metrics.current_phase} />
        </div>
      </div>

      {/* Progress Chart */}
      <Panel title="Knee flexion, week by week" subtitle="Captured from every session" icon={Activity}>
        <div className="p-4">
          <ProgressChart
            data={chartData}
            title="Weekly progression"
            subtitle="Last 8 weeks of tracked knee flexion improvement"
            targetValue={metrics.target_metrics.knee_flexion_target}
            unit="°"
            height={280}
          />
        </div>
      </Panel>
    </div>
  );
}

/**
 * Prepare comparison table data from metrics
 */
function prepareComparisonData(metrics: PatientMetrics): ProgressComparisonRow[] {
  const { weekly_metrics } = metrics;

  if (weekly_metrics.length < 2) {
    return [];
  }

  const currentWeek = weekly_metrics[weekly_metrics.length - 1];
  const previousWeek = weekly_metrics[weekly_metrics.length - 2];

  return [
    {
      metric: 'Knee flexion (peak)',
      currentWeek: currentWeek.knee_flexion_avg,
      previousWeek: previousWeek.knee_flexion_avg,
      change: calculateChange(currentWeek.knee_flexion_avg, previousWeek.knee_flexion_avg),
      changeDirection: getDirection(currentWeek.knee_flexion_avg, previousWeek.knee_flexion_avg),
      unit: '°',
      isPositive: true, // Higher knee flexion is better
    },
    {
      metric: 'Knee extension',
      currentWeek: currentWeek.knee_extension_avg,
      previousWeek: previousWeek.knee_extension_avg,
      change: calculateChange(currentWeek.knee_extension_avg, previousWeek.knee_extension_avg),
      changeDirection: getDirection(currentWeek.knee_extension_avg, previousWeek.knee_extension_avg),
      unit: '°',
      isPositive: false, // Lower (more negative) extension is better
    },
    {
      metric: 'Form score',
      currentWeek: currentWeek.form_score_avg,
      previousWeek: previousWeek.form_score_avg,
      change: calculateChange(currentWeek.form_score_avg, previousWeek.form_score_avg),
      changeDirection: getDirection(currentWeek.form_score_avg, previousWeek.form_score_avg),
      unit: '',
      isPositive: true, // Higher form score is better
    },
    {
      metric: 'Reps completed',
      currentWeek: currentWeek.reps_completed,
      previousWeek: previousWeek.reps_completed,
      change: Math.abs(currentWeek.reps_completed - previousWeek.reps_completed),
      changeDirection: getDirection(currentWeek.reps_completed, previousWeek.reps_completed),
      unit: ' reps',
      isPositive: true, // More reps is better
    },
    {
      metric: 'Sessions',
      currentWeek: currentWeek.sessions_completed,
      previousWeek: previousWeek.sessions_completed,
      change: Math.abs(currentWeek.sessions_completed - previousWeek.sessions_completed),
      changeDirection: getDirection(currentWeek.sessions_completed, previousWeek.sessions_completed),
      unit: '',
      isPositive: true, // More sessions is better
    },
  ];
}

/**
 * Prepare chart data from metrics
 */
function prepareChartData(metrics: PatientMetrics): ProgressChartData[] {
  const { weekly_metrics, target_metrics } = metrics;

  // Get last 8 weeks
  const recentWeeks = weekly_metrics.slice(-8);

  return recentWeeks.map((week, index) => {
    // Determine bar color based on progress
    const progressToTarget = target_metrics.knee_flexion_target > 0
      ? week.knee_flexion_avg / target_metrics.knee_flexion_target
      : 0;

    let barColor = '#94a3b8'; // Grey for low progress
    if (progressToTarget >= 0.9) {
      barColor = '#10806C'; // Green - near or at target
    } else if (progressToTarget >= 0.7) {
      barColor = '#a4feb7'; // Mint - good progress
    } else if (progressToTarget >= 0.5) {
      barColor = '#fbbf24'; // Amber - moderate progress
    }

    return {
      weekLabel: `Wk ${index + 1}`,
      weekStart: week.week_start,
      value: Math.round(week.knee_flexion_avg),
      target: index === recentWeeks.length - 1 ? target_metrics.knee_flexion_target : undefined,
      barColor,
    };
  });
}

/**
 * Calculate percentage change between two values
 */
function calculateChange(current: number, previous: number): number {
  if (previous === 0) return 0;
  const change = ((current - previous) / Math.abs(previous)) * 100;
  return Math.round(change * 10) / 10; // 1 decimal place
}

/**
 * Determine direction of change
 */
function getDirection(current: number, previous: number): 'up' | 'down' | 'flat' {
  const diff = current - previous;
  if (Math.abs(diff) < 0.5) return 'flat'; // Threshold for "no change"
  return diff > 0 ? 'up' : 'down';
}

/**
 * Get current week number from metrics
 */
function getCurrentWeekNumber(metrics: PatientMetrics): number {
  return metrics.current_phase.current_week;
}
