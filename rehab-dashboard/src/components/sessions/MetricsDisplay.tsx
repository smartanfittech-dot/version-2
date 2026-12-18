/**
 * Metrics Display
 *
 * Displays extracted metrics from session analysis.
 * Shows max heel height, longest hold, angle at peak, etc.
 */

'use client';

import React from 'react';
import type { MetricsSnapshot } from '@/types/annotations';
import { TrendingUp, Clock, Target, Activity } from '@/components/icons';

interface MetricsDisplayProps {
  metrics: MetricsSnapshot;
  position?: 'overlay' | 'sidebar';
}

export function MetricsDisplay({ metrics, position = 'overlay' }: MetricsDisplayProps) {
  const metricItems = [
    {
      label: 'Max heel height',
      value: metrics.max_heel_height ? `${metrics.max_heel_height.toFixed(1)} cm` : 'N/A',
      icon: TrendingUp,
      color: 'text-blue-600',
      bgColor: 'bg-blue-50',
    },
    {
      label: 'Longest hold',
      value: metrics.longest_hold ? `${metrics.longest_hold.toFixed(1)} s` : 'N/A',
      icon: Clock,
      color: 'text-amber-600',
      bgColor: 'bg-amber-50',
    },
    {
      label: 'Angle at peak',
      value: metrics.angle_at_peak ? `${metrics.angle_at_peak.toFixed(0)}°` : 'N/A',
      icon: Target,
      color: 'text-green-600',
      bgColor: 'bg-green-50',
    },
    {
      label: 'Avg form score',
      value: metrics.avg_form_score ? `${metrics.avg_form_score.toFixed(0)}%` : 'N/A',
      icon: Activity,
      color: 'text-purple-600',
      bgColor: 'bg-purple-50',
    },
  ];

  if (position === 'overlay') {
    return (
      <div className="absolute right-4 top-4 space-y-2">
        {metricItems.map((item, index) => (
          <MetricCard key={index} {...item} compact />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      {metricItems.map((item, index) => (
        <MetricCard key={index} {...item} />
      ))}
    </div>
  );
}

interface MetricCardProps {
  label: string;
  value: string;
  icon: React.ComponentType<{ size?: number }>;
  color: string;
  bgColor: string;
  compact?: boolean;
}

function MetricCard({ label, value, icon: Icon, color, bgColor, compact = false }: MetricCardProps) {
  if (compact) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-white/20 bg-black/60 px-3 py-2 backdrop-blur-sm">
        <div className={`rounded-full p-1.5 ${bgColor} ${color}`}>
          <Icon size={14} />
        </div>
        <div>
          <p className="text-xs text-white/70">{label}</p>
          <p className="text-sm font-bold text-white tabular-nums">{value}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-lg border border-sr-line bg-white p-3">
      <div className={`rounded-full p-2.5 ${bgColor} ${color}`}>
        <Icon size={18} />
      </div>
      <div>
        <p className="text-xs text-sr-muted">{label}</p>
        <p className="text-lg font-bold text-sr-ink tabular-nums">{value}</p>
      </div>
    </div>
  );
}

/**
 * Metrics Summary Card - for sidebar display
 */
export function MetricsSummaryCard({ metrics }: { metrics: MetricsSnapshot }) {
  return (
    <div className="rounded-lg border border-sr-line bg-white p-4">
      <h3 className="mb-3 text-sm font-semibold text-sr-ink">Session Metrics</h3>

      <div className="space-y-3">
        {/* Reps */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-sr-muted">Rep count</span>
          <span className="text-sm font-semibold text-sr-ink tabular-nums">
            {metrics.rep_count || 0} reps
          </span>
        </div>

        {/* Range of Motion */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-sr-muted">Range of motion</span>
          <span className="text-sm font-semibold text-sr-ink tabular-nums">
            {metrics.range_of_motion ? metrics.range_of_motion.toFixed(0) : 0}°
          </span>
        </div>

        {/* Form Score */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-sr-muted">Form score</span>
          <div className="flex items-center gap-2">
            <div className="h-2 w-24 overflow-hidden rounded-full bg-gray-200">
              <div
                className="h-full rounded-full bg-sr-primary transition-all"
                style={{ width: `${metrics.avg_form_score || 0}%` }}
              />
            </div>
            <span className="text-sm font-semibold text-sr-ink tabular-nums">
              {metrics.avg_form_score ? metrics.avg_form_score.toFixed(0) : 0}%
            </span>
          </div>
        </div>

        {/* Peak Frame */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-sr-muted">Peak frame</span>
          <span className="text-sm font-semibold text-sr-ink tabular-nums">
            Frame {metrics.peak_frame || 0}
          </span>
        </div>
      </div>
    </div>
  );
}
