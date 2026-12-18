/**
 * Weekly Comparison Table
 *
 * Displays week-over-week metrics comparison with change indicators.
 * Shows current week vs. previous week for key metrics like knee flexion,
 * form score, reps completed, etc.
 */

'use client';

import React from 'react';
import { tableCellStyle, tableHeadStyle, BORDER, GREEN, MUTED } from '@/components/dashboard/widgets';
import type { ProgressComparisonRow } from '@/types/patient-metrics';
import { ArrowUp, ArrowDown, Minus } from '@/components/icons';

interface WeeklyComparisonTableProps {
  rows: ProgressComparisonRow[];
  currentWeekLabel: string; // e.g., "Week 5"
  previousWeekLabel: string; // e.g., "Week 4"
}

export function WeeklyComparisonTable({
  rows,
  currentWeekLabel,
  previousWeekLabel,
}: WeeklyComparisonTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr>
            <th style={tableHeadStyle}>Measure</th>
            <th style={{ ...tableHeadStyle, textAlign: 'right' }}>{currentWeekLabel}</th>
            <th style={{ ...tableHeadStyle, textAlign: 'right' }}>{previousWeekLabel}</th>
            <th style={{ ...tableHeadStyle, textAlign: 'right' }}>Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              <td style={tableCellStyle}>
                <span className="font-medium text-sr-ink">{row.metric}</span>
              </td>
              <td style={{ ...tableCellStyle, textAlign: 'right' }}>
                <span className="font-semibold tabular-nums text-sr-ink">
                  {row.currentWeek}
                  {row.unit}
                </span>
              </td>
              <td style={{ ...tableCellStyle, textAlign: 'right' }}>
                <span className="tabular-nums text-sr-muted">
                  {row.previousWeek}
                  {row.unit}
                </span>
              </td>
              <td style={{ ...tableCellStyle, textAlign: 'right' }}>
                <ChangeIndicator
                  change={row.change}
                  direction={row.changeDirection}
                  isPositive={row.isPositive}
                  unit={row.unit}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface ChangeIndicatorProps {
  change: number;
  direction: 'up' | 'down' | 'flat';
  isPositive: boolean;
  unit: string;
}

function ChangeIndicator({ change, direction, isPositive, unit }: ChangeIndicatorProps) {
  if (direction === 'flat') {
    return (
      <div className="inline-flex items-center gap-1 rounded-full bg-sr-grey-soft px-2.5 py-1 text-xs font-medium text-sr-grey">
        <Minus size={12} />
        <span className="tabular-nums">No change</span>
      </div>
    );
  }

  const isGoodChange = (direction === 'up' && isPositive) || (direction === 'down' && !isPositive);
  const colorClass = isGoodChange
    ? 'bg-green-50 text-green-700'
    : 'bg-red-50 text-red-700';

  const Icon = direction === 'up' ? ArrowUp : ArrowDown;
  const sign = direction === 'up' ? '+' : '';

  return (
    <div className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${colorClass}`}>
      <Icon size={12} />
      <span className="tabular-nums">
        {sign}{Math.abs(change)}
        {unit}
      </span>
    </div>
  );
}
