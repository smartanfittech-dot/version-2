/**
 * Notification Toast
 *
 * Toast notification that appears in the corner of the screen.
 * Supports different variants, auto-dismiss, and actions.
 * Similar to Slack's notification style.
 */

'use client';

import React, { useEffect, useState } from 'react';
import { X, Calendar, UserPlus, MessageSquare, CheckCircle, AlertTriangle, Edit2, Send } from '@/components/icons';
import type { NotificationToast as ToastData, NotificationType } from '@/types/notifications';

interface NotificationToastProps {
  toast: ToastData;
  onDismiss: () => void;
}

export function NotificationToast({ toast, onDismiss }: NotificationToastProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  // Slide in animation
  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 10);
    return () => clearTimeout(timer);
  }, []);

  // Auto-dismiss
  useEffect(() => {
    if (toast.duration > 0) {
      const timer = setTimeout(() => {
        handleDismiss();
      }, toast.duration);

      return () => clearTimeout(timer);
    }
  }, [toast.duration]);

  const handleDismiss = () => {
    setIsExiting(true);
    setTimeout(() => {
      onDismiss();
    }, 300); // Match animation duration
  };

  const config = getToastConfig(toast.variant);
  const Icon = getNotificationIcon(toast.type);

  return (
    <div
      className={`pointer-events-auto mb-3 w-full max-w-sm overflow-hidden rounded-lg border shadow-lg transition-all duration-300 ${
        config.bgClass
      } ${config.borderClass} ${
        isVisible && !isExiting
          ? 'translate-x-0 opacity-100'
          : 'translate-x-full opacity-0'
      }`}
      role="alert"
      aria-live="polite"
    >
      <div className="flex items-start gap-3 p-4">
        {/* Icon */}
        <div className={`flex-shrink-0 ${config.iconColor}`}>
          <Icon size={20} />
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-semibold ${config.textClass}`}>{toast.title}</p>
          <p className="mt-0.5 text-sm text-sr-ink">{toast.message}</p>

          {/* Action button */}
          {toast.action && (
            <button
              onClick={toast.action.onClick}
              className={`mt-2 text-xs font-medium ${config.actionColor} hover:underline`}
            >
              {toast.action.label}
            </button>
          )}
        </div>

        {/* Dismiss button */}
        {toast.dismissible && (
          <button
            onClick={handleDismiss}
            className="flex-shrink-0 rounded p-1 text-sr-muted transition-colors hover:bg-black/5 hover:text-sr-ink"
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

function getToastConfig(variant: ToastData['variant']) {
  switch (variant) {
    case 'success':
      return {
        bgClass: 'bg-green-50',
        borderClass: 'border-green-200',
        textClass: 'text-green-900',
        iconColor: 'text-green-600',
        actionColor: 'text-green-700',
      };
    case 'warning':
      return {
        bgClass: 'bg-amber-50',
        borderClass: 'border-amber-200',
        textClass: 'text-amber-900',
        iconColor: 'text-amber-600',
        actionColor: 'text-amber-700',
      };
    case 'error':
      return {
        bgClass: 'bg-red-50',
        borderClass: 'border-red-200',
        textClass: 'text-red-900',
        iconColor: 'text-red-600',
        actionColor: 'text-red-700',
      };
    case 'info':
    default:
      return {
        bgClass: 'bg-blue-50',
        borderClass: 'border-blue-200',
        textClass: 'text-blue-900',
        iconColor: 'text-blue-600',
        actionColor: 'text-blue-700',
      };
  }
}

function getNotificationIcon(type: NotificationType) {
  switch (type) {
    case 'upcoming_meeting':
      return Calendar;
    case 'new_join_request':
      return UserPlus;
    case 'new_message':
      return MessageSquare;
    case 'session_completed':
      return CheckCircle;
    case 'patient_alert':
    case 'form_issue':
      return AlertTriangle;
    case 'program_change':
      return Edit2;
    case 'annotation_sent':
      return Send;
    default:
      return MessageSquare;
  }
}
