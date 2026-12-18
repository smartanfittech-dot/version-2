/**
 * Patient Feedback Card
 *
 * Displays patient-submitted feedback in message threads.
 * Shows pain level, difficulty rating, and notes with visual indicators.
 */

'use client';

import React from 'react';
import { AlertCircle, Activity, MessageSquare, Calendar } from '@/components/icons';
import type { Timestamp } from 'firebase/firestore';

interface PatientFeedback {
  session_id: string;
  pain_level?: number; // 0-10
  difficulty_level?: number; // 1-5
  notes?: string;
  submitted_at: Timestamp;
}

interface PatientFeedbackCardProps {
  feedback: PatientFeedback;
  sessionName?: string;
  patientName?: string;
}

export function PatientFeedbackCard({
  feedback,
  sessionName,
  patientName,
}: PatientFeedbackCardProps) {
  const submittedDate = feedback.submitted_at.toDate();

  return (
    <div className="overflow-hidden rounded-lg border border-sr-line bg-gradient-to-br from-blue-50 to-indigo-50">
      {/* Header */}
      <div className="border-b border-blue-200 bg-blue-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare size={16} className="text-blue-600" />
          <h3 className="text-sm font-semibold text-blue-900">
            Patient Feedback
          </h3>
        </div>
        {patientName && (
          <p className="mt-1 text-xs text-blue-700">From {patientName}</p>
        )}
      </div>

      {/* Content */}
      <div className="space-y-4 p-4">
        {/* Session info */}
        {sessionName && (
          <div className="flex items-center gap-2 text-sm text-sr-muted">
            <Calendar size={14} />
            <span>{sessionName}</span>
            <span className="text-xs">
              · {formatRelativeTime(submittedDate)}
            </span>
          </div>
        )}

        {/* Pain level */}
        {feedback.pain_level !== undefined && (
          <div>
            <div className="mb-2 flex items-center gap-2">
              <AlertCircle
                size={16}
                className={getPainLevelColor(feedback.pain_level).icon}
              />
              <span className="text-sm font-medium text-sr-ink">
                Pain Level: {feedback.pain_level}/10
              </span>
            </div>

            <div className="relative h-2 overflow-hidden rounded-full bg-gray-200">
              <div
                className={`h-full transition-all ${getPainLevelColor(feedback.pain_level).bar}`}
                style={{ width: `${(feedback.pain_level / 10) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Difficulty level */}
        {feedback.difficulty_level !== undefined && (
          <div>
            <div className="mb-2 flex items-center gap-2">
              <Activity
                size={16}
                className={getDifficultyLevelColor(feedback.difficulty_level).icon}
              />
              <span className="text-sm font-medium text-sr-ink">
                Difficulty: {getDifficultyLabel(feedback.difficulty_level)}
              </span>
            </div>

            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((level) => (
                <div
                  key={level}
                  className={`h-2 flex-1 rounded-sm ${
                    level <= feedback.difficulty_level!
                      ? getDifficultyLevelColor(feedback.difficulty_level!).bar
                      : 'bg-gray-200'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {/* Notes */}
        {feedback.notes && (
          <div className="rounded-lg bg-white p-3">
            <p className="text-sm font-medium text-sr-ink">Notes:</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-sr-muted">
              {feedback.notes}
            </p>
          </div>
        )}
      </div>

      {/* Footer timestamp */}
      <div className="border-t border-blue-200 bg-blue-50 px-4 py-2">
        <p className="text-xs text-blue-700">
          Submitted {submittedDate.toLocaleDateString()} at{' '}
          {submittedDate.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </p>
      </div>
    </div>
  );
}

/**
 * Get color classes for pain level
 */
function getPainLevelColor(level: number): { icon: string; bar: string } {
  if (level === 0) {
    return { icon: 'text-green-600', bar: 'bg-green-500' };
  } else if (level <= 3) {
    return { icon: 'text-yellow-600', bar: 'bg-yellow-500' };
  } else if (level <= 6) {
    return { icon: 'text-orange-600', bar: 'bg-orange-500' };
  } else {
    return { icon: 'text-red-600', bar: 'bg-red-500' };
  }
}

/**
 * Get color classes for difficulty level
 */
function getDifficultyLevelColor(level: number): { icon: string; bar: string } {
  if (level === 1) {
    return { icon: 'text-green-600', bar: 'bg-green-500' };
  } else if (level === 2) {
    return { icon: 'text-blue-600', bar: 'bg-blue-500' };
  } else if (level === 3) {
    return { icon: 'text-yellow-600', bar: 'bg-yellow-500' };
  } else if (level === 4) {
    return { icon: 'text-orange-600', bar: 'bg-orange-500' };
  } else {
    return { icon: 'text-red-600', bar: 'bg-red-500' };
  }
}

/**
 * Get difficulty level label
 */
function getDifficultyLabel(level: number): string {
  const labels = {
    1: 'Very Easy',
    2: 'Easy',
    3: 'Moderate',
    4: 'Hard',
    5: 'Very Hard',
  };
  return labels[level as keyof typeof labels] || 'Unknown';
}

/**
 * Format relative time (e.g., "2 hours ago")
 */
function formatRelativeTime(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}
