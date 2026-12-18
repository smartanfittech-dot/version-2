/**
 * Program Phase Card
 *
 * Displays the current program phase with adherence and completion percentages.
 * Shows visual progress rings for adherence and reps completion.
 */

'use client';

import React from 'react';
import type { ProgramPhase } from '@/types/patient-metrics';
import { GREEN, MUTED } from '@/components/dashboard/widgets';
import { Calendar } from '@/components/icons';

interface ProgramPhaseCardProps {
  phase: ProgramPhase;
}

export function ProgramPhaseCard({ phase }: ProgramPhaseCardProps) {
  return (
    <div className="rounded-xl border border-sr-line bg-white p-5">
      {/* Phase Header */}
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-sr-muted">Program</p>
          <h3 className="mt-1 text-base font-semibold text-sr-ink">{phase.phase_name}</h3>
          <p className="mt-1 text-xs text-sr-muted">
            Week {phase.current_week} of {phase.total_weeks} · {Math.ceil((phase.total_weeks - phase.current_week) * 7)} days to go
          </p>
        </div>
        <div className="rounded-lg bg-sr-primary/10 p-2 text-sr-primary">
          <Calendar size={18} />
        </div>
      </div>

      {/* Progress Stats */}
      <div className="mt-5 grid grid-cols-2 gap-4">
        {/* Adherence */}
        <div className="flex flex-col items-center">
          <CircularProgress percentage={phase.adherence_pct} size={80} strokeWidth={6} />
          <p className="mt-2 text-xs font-medium text-sr-muted">Adherence</p>
        </div>

        {/* Reps Completion */}
        <div className="flex flex-col items-center">
          <CircularProgress percentage={phase.reps_completion_pct} size={80} strokeWidth={6} />
          <p className="mt-2 text-xs font-medium text-sr-muted">Reps done</p>
        </div>
      </div>

      {/* Timeline */}
      <div className="mt-5 border-t border-sr-line pt-4">
        <div className="flex items-center justify-between text-xs">
          <span className="text-sr-muted">Started {formatDate(phase.start_date)}</span>
          <span className="text-sr-muted">Target {formatDate(phase.target_end_date)}</span>
        </div>
      </div>
    </div>
  );
}

interface CircularProgressProps {
  percentage: number;
  size: number;
  strokeWidth: number;
}

function CircularProgress({ percentage, size, strokeWidth }: CircularProgressProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;

  // Determine color based on percentage
  const getColor = () => {
    if (percentage >= 90) return GREEN;
    if (percentage >= 70) return '#f59e0b'; // Amber
    return '#ef4444'; // Red
  };

  const color = getColor();

  return (
    <div className="relative inline-flex items-center justify-center">
      <svg width={size} height={size} className="-rotate-90 transform">
        {/* Background circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#e5e7eb"
          strokeWidth={strokeWidth}
        />
        {/* Progress circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-500"
        />
      </svg>
      {/* Percentage text */}
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-lg font-bold" style={{ color }}>
          {Math.round(percentage)}%
        </span>
      </div>
    </div>
  );
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  const month = date.toLocaleDateString('en-US', { month: 'short' });
  const day = date.getDate();
  return `${month} ${day}`;
}
