/**
 * Planner Actions
 *
 * Action buttons for the program planner.
 * Save template, notify patient, reset, and navigation controls.
 */

'use client';

import React, { useState } from 'react';
import { Save, Send, RotateCcw, Calendar } from '@/components/icons';

interface PlannerActionsProps {
  hasChanges: boolean;
  onSaveTemplate: (templateName: string) => Promise<void>;
  onNotifyPatient: (message?: string) => Promise<void>;
  onReset: () => void;
  onNavigateWeek: (direction: 'prev' | 'next') => void;
  currentWeekStart: string; // YYYY-MM-DD
  isSaving?: boolean;
}

export function PlannerActions({
  hasChanges,
  onSaveTemplate,
  onNotifyPatient,
  onReset,
  onNavigateWeek,
  currentWeekStart,
  isSaving = false,
}: PlannerActionsProps) {
  const [showSaveTemplateDialog, setShowSaveTemplateDialog] = useState(false);
  const [showNotifyDialog, setShowNotifyDialog] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [notificationMessage, setNotificationMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSaveTemplate = async () => {
    if (!templateName.trim()) {
      alert('Please enter a template name');
      return;
    }

    setSaving(true);
    try {
      await onSaveTemplate(templateName);
      setShowSaveTemplateDialog(false);
      setTemplateName('');
    } catch (error) {
      console.error('Failed to save template:', error);
      alert('Failed to save template');
    } finally {
      setSaving(false);
    }
  };

  const handleNotifyPatient = async () => {
    setSaving(true);
    try {
      await onNotifyPatient(notificationMessage || undefined);
      setShowNotifyDialog(false);
      setNotificationMessage('');
    } catch (error) {
      console.error('Failed to notify patient:', error);
      alert('Failed to send notification');
    } finally {
      setSaving(false);
    }
  };

  const weekStartDate = new Date(currentWeekStart);
  const weekEndDate = new Date(weekStartDate);
  weekEndDate.setDate(weekEndDate.getDate() + 6);

  return (
    <>
      <div className="flex items-center justify-between border-b border-sr-line bg-sr-shelf px-6 py-4">
        {/* Week navigation */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigateWeek('prev')}
            className="rounded p-2 text-sr-muted transition-colors hover:bg-sr-page hover:text-sr-ink"
            title="Previous week"
          >
            <Calendar size={20} />
          </button>

          <div className="text-sm">
            <p className="font-semibold text-sr-ink">
              {formatDateRange(weekStartDate, weekEndDate)}
            </p>
            <p className="text-xs text-sr-muted">
              {isCurrentWeek(weekStartDate) ? 'Current week' : formatWeekLabel(weekStartDate)}
            </p>
          </div>

          <button
            onClick={() => onNavigateWeek('next')}
            className="rounded p-2 text-sr-muted transition-colors hover:bg-sr-page hover:text-sr-ink"
            title="Next week"
          >
            <Calendar size={20} />
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={onReset}
            disabled={!hasChanges || isSaving}
            className="inline-flex items-center gap-2 rounded-lg border border-sr-line bg-white px-4 py-2 text-sm font-medium text-sr-muted transition-colors hover:bg-sr-shelf disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw size={16} />
            Reset
          </button>

          <button
            onClick={() => setShowSaveTemplateDialog(true)}
            disabled={!hasChanges || isSaving}
            className="inline-flex items-center gap-2 rounded-lg border border-sr-line bg-white px-4 py-2 text-sm font-medium text-sr-ink transition-colors hover:bg-sr-shelf disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save size={16} />
            Save as Template
          </button>

          <button
            onClick={() => setShowNotifyDialog(true)}
            disabled={!hasChanges || isSaving}
            className="inline-flex items-center gap-2 rounded-lg bg-sr-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sr-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send size={16} />
            {isSaving ? 'Saving...' : 'Save & Notify Patient'}
          </button>
        </div>
      </div>

      {/* Save Template Dialog */}
      {showSaveTemplateDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-sr-ink">Save as Template</h3>
            <p className="mt-1 text-sm text-sr-muted">
              Save this weekly program as a reusable template
            </p>

            <div className="mt-4">
              <label className="block text-sm font-medium text-sr-ink">
                Template Name
              </label>
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="e.g., ACL Recovery Week 1"
                className="mt-1 w-full rounded-lg border border-sr-line px-3 py-2 text-sm text-sr-ink focus:border-sr-primary focus:outline-none focus:ring-1 focus:ring-sr-primary"
                autoFocus
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                onClick={() => {
                  setShowSaveTemplateDialog(false);
                  setTemplateName('');
                }}
                disabled={saving}
                className="rounded-lg border border-sr-line bg-white px-4 py-2 text-sm font-medium text-sr-muted transition-colors hover:bg-sr-shelf"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveTemplate}
                disabled={saving || !templateName.trim()}
                className="rounded-lg bg-sr-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sr-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Template'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notify Patient Dialog */}
      {showNotifyDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-sr-ink">Notify Patient</h3>
            <p className="mt-1 text-sm text-sr-muted">
              Send notification about program updates
            </p>

            <div className="mt-4">
              <label className="block text-sm font-medium text-sr-ink">
                Message (Optional)
              </label>
              <textarea
                value={notificationMessage}
                onChange={(e) => setNotificationMessage(e.target.value)}
                placeholder="Add a personal message about the program changes..."
                rows={4}
                className="mt-1 w-full resize-none rounded-lg border border-sr-line px-3 py-2 text-sm text-sr-ink focus:border-sr-primary focus:outline-none focus:ring-1 focus:ring-sr-primary"
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                onClick={() => {
                  setShowNotifyDialog(false);
                  setNotificationMessage('');
                }}
                disabled={saving}
                className="rounded-lg border border-sr-line bg-white px-4 py-2 text-sm font-medium text-sr-muted transition-colors hover:bg-sr-shelf"
              >
                Cancel
              </button>
              <button
                onClick={handleNotifyPatient}
                disabled={saving}
                className="rounded-lg bg-sr-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sr-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? 'Sending...' : 'Save & Send Notification'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Format date range (e.g., "Jan 1 - Jan 7")
 */
function formatDateRange(start: Date, end: Date): string {
  const startStr = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endStr = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${startStr} - ${endStr}`;
}

/**
 * Check if week is current week
 */
function isCurrentWeek(weekStart: Date): boolean {
  const today = new Date();
  const todayMonday = new Date(today);
  todayMonday.setDate(today.getDate() - today.getDay() + 1); // Get Monday
  todayMonday.setHours(0, 0, 0, 0);

  weekStart.setHours(0, 0, 0, 0);

  return weekStart.getTime() === todayMonday.getTime();
}

/**
 * Format week label (e.g., "Next week", "2 weeks ago")
 */
function formatWeekLabel(weekStart: Date): string {
  const today = new Date();
  const todayMonday = new Date(today);
  todayMonday.setDate(today.getDate() - today.getDay() + 1);
  todayMonday.setHours(0, 0, 0, 0);

  weekStart.setHours(0, 0, 0, 0);

  const diffDays = Math.floor((weekStart.getTime() - todayMonday.getTime()) / (1000 * 60 * 60 * 24));
  const diffWeeks = Math.floor(diffDays / 7);

  if (diffWeeks === 1) return 'Next week';
  if (diffWeeks === -1) return 'Last week';
  if (diffWeeks > 1) return `${diffWeeks} weeks ahead`;
  if (diffWeeks < -1) return `${Math.abs(diffWeeks)} weeks ago`;

  return '';
}
