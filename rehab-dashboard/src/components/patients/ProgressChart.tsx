/**
 * Progress Chart
 *
 * Visual bar chart showing weekly progression of a key metric (e.g., knee flexion).
 * Displays bars for each week with a target line overlay.
 * Color-coded based on progress towards target.
 */

'use client';

import React from 'react';
import type { ProgressChartData } from '@/types/patient-metrics';
import { GREEN, MUTED, BORDER } from '@/components/dashboard/widgets';

interface ProgressChartProps {
  data: ProgressChartData[];
  title: string;
  subtitle?: string;
  targetValue?: number;
  unit: string; // e.g., "°", "reps", "%"
  height?: number; // SVG height in pixels
}

export function ProgressChart({
  data,
  title,
  subtitle,
  targetValue,
  unit,
  height = 280,
}: ProgressChartProps) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-sr-line bg-white p-8">
        <p className="text-sm text-sr-muted">No data available</p>
      </div>
    );
  }

  const width = 600;
  const padX = 50;
  const padTop = 40;
  const padBottom = 50;
  const chartHeight = height - padTop - padBottom;
  const chartWidth = width - padX * 2;

  // Calculate max value for Y-axis
  const maxDataValue = Math.max(...data.map((d) => d.value));
  const maxYValue = targetValue ? Math.max(maxDataValue, targetValue) : maxDataValue;
  const yMax = Math.ceil(maxYValue * 1.1); // Add 10% padding

  // Calculate bar positions
  const barCount = data.length;
  const barSpacing = 8;
  const barWidth = (chartWidth - barSpacing * (barCount - 1)) / barCount;

  const getX = (index: number) => padX + index * (barWidth + barSpacing);
  const getY = (value: number) => padTop + chartHeight * (1 - value / yMax);
  const getBarHeight = (value: number) => (chartHeight * value) / yMax;

  // Y-axis ticks
  const yTicks = 5;
  const yTickValues = Array.from({ length: yTicks }, (_, i) => Math.round((yMax / (yTicks - 1)) * i));

  // Calculate target line Y position if target is provided
  const targetY = targetValue ? getY(targetValue) : null;

  return (
    <div className="rounded-xl border border-sr-line bg-white p-4">
      {/* Header */}
      <div className="mb-4">
        <h3 className="text-base font-semibold text-sr-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-sr-muted">{subtitle}</p>}
      </div>

      {/* Chart */}
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" preserveAspectRatio="xMidYMid meet">
        <defs>
          {/* Gradient for bars */}
          <linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={GREEN} stopOpacity="0.95" />
            <stop offset="100%" stopColor={GREEN} stopOpacity="0.75" />
          </linearGradient>
        </defs>

        {/* Y-axis grid lines */}
        {yTickValues.map((tickValue, i) => {
          if (i === 0) return null; // Skip 0
          const y = getY(tickValue);
          return (
            <g key={i}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke={BORDER}
                strokeWidth="1"
                strokeDasharray="4,4"
              />
              <text
                x={padX - 10}
                y={y}
                textAnchor="end"
                fill={MUTED}
                fontSize="11"
                dominantBaseline="middle"
              >
                {tickValue}{unit}
              </text>
            </g>
          );
        })}

        {/* Target line */}
        {targetY !== null && targetValue !== undefined && (
          <g>
            <line
              x1={padX}
              y1={targetY}
              x2={width - padX}
              y2={targetY}
              stroke="#ef4444"
              strokeWidth="2"
              strokeDasharray="6,4"
            />
            <text
              x={width - padX + 5}
              y={targetY}
              fill="#ef4444"
              fontSize="11"
              fontWeight="600"
              dominantBaseline="middle"
            >
              Target: {targetValue}{unit}
            </text>
          </g>
        )}

        {/* Bars */}
        {data.map((d, i) => {
          const x = getX(i);
          const y = getY(d.value);
          const bHeight = getBarHeight(d.value);

          // Determine bar color based on progress
          const isNearTarget = targetValue && d.value >= targetValue * 0.9;
          const barColor = isNearTarget ? GREEN : d.barColor || 'url(#barGradient)';

          return (
            <g key={i}>
              {/* Bar */}
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={bHeight}
                fill={barColor}
                rx="4"
                ry="4"
                className="transition-all hover:opacity-80"
              />

              {/* Value label on top of bar */}
              <text
                x={x + barWidth / 2}
                y={y - 8}
                textAnchor="middle"
                fill={GREEN}
                fontSize="12"
                fontWeight="600"
              >
                {d.value}{unit}
              </text>

              {/* Week label */}
              <text
                x={x + barWidth / 2}
                y={height - padBottom + 20}
                textAnchor="middle"
                fill={MUTED}
                fontSize="11"
              >
                {d.weekLabel}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Legend */}
      {targetValue && (
        <div className="mt-4 flex items-center justify-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <div className="h-3 w-3 rounded" style={{ backgroundColor: GREEN }}></div>
            <span className="text-sr-muted">Actual</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="h-0.5 w-5 bg-red-500"></div>
            <span className="text-sr-muted">Target</span>
          </div>
        </div>
      )}
    </div>
  );
}
