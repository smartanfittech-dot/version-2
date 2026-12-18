/**
 * Progress Alerts
 *
 * Displays progress alerts and warnings for the patient.
 * E.g., "Doing the work, not getting the result" when high adherence but low improvement.
 */

'use client';

import React from 'react';
import type { ProgressAlert } from '@/types/patient-metrics';
import { AlertTriangle, Info, CheckCircle2, X } from '@/components/icons';

interface ProgressAlertsProps {
  alerts: ProgressAlert[];
  onDismiss?: (alert: ProgressAlert, index: number) => void;
}

export function ProgressAlerts({ alerts, onDismiss }: ProgressAlertsProps) {
  // Filter out dismissed alerts
  const activeAlerts = alerts.filter((alert) => !alert.dismissed);

  if (activeAlerts.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      {activeAlerts.map((alert, index) => (
        <AlertBanner key={index} alert={alert} onDismiss={() => onDismiss?.(alert, index)} />
      ))}
    </div>
  );
}

interface AlertBannerProps {
  alert: ProgressAlert;
  onDismiss?: () => void;
}

function AlertBanner({ alert, onDismiss }: AlertBannerProps) {
  const config = getAlertConfig(alert.type);

  return (
    <div
      className={`flex items-start gap-3 rounded-lg border p-4 ${config.bgClass} ${config.borderClass}`}
      role="alert"
    >
      {/* Icon */}
      <div className={`flex-shrink-0 ${config.iconColor}`}>
        <config.Icon size={20} />
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className={`text-sm font-semibold ${config.textClass}`}>{config.title}</p>
            <p className="mt-1 text-sm text-sr-ink">{alert.message}</p>

            {/* Metrics reference */}
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-sr-muted">
              <span>
                Sessions: {alert.metrics_reference.sessions_completed}/
                {alert.metrics_reference.sessions_assigned}
              </span>
              <span>Improvement: {alert.metrics_reference.improvement_pct.toFixed(1)}%</span>
            </div>
          </div>

          {/* Dismiss button */}
          {onDismiss && (
            <button
              onClick={onDismiss}
              className="flex-shrink-0 rounded p-1 text-sr-muted transition-colors hover:bg-white/50 hover:text-sr-ink"
              aria-label="Dismiss alert"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function getAlertConfig(type: ProgressAlert['type']) {
  switch (type) {
    case 'warning':
      return {
        Icon: AlertTriangle,
        title: 'Attention needed',
        bgClass: 'bg-amber-50',
        borderClass: 'border-amber-200',
        textClass: 'text-amber-900',
        iconColor: 'text-amber-600',
      };
    case 'info':
      return {
        Icon: Info,
        title: 'Progress update',
        bgClass: 'bg-blue-50',
        borderClass: 'border-blue-200',
        textClass: 'text-blue-900',
        iconColor: 'text-blue-600',
      };
    case 'success':
      return {
        Icon: CheckCircle2,
        title: 'Great progress!',
        bgClass: 'bg-green-50',
        borderClass: 'border-green-200',
        textClass: 'text-green-900',
        iconColor: 'text-green-600',
      };
  }
}
