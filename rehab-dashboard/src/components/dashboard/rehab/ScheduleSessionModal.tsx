/**
 * Schedule Session Modal
 *
 * Modal for scheduling a workout session with timing details.
 * Appears when physio saves a workout day in the rehab program planner.
 */

'use client';

import { useState, useTransition } from 'react';
import { X } from '@/components/icons';
import type { SessionTimeOfDay } from '@/lib/rehab/sessionTiming';

interface ScheduleSessionModalProps {
  open: boolean;
  onClose: () => void;
  date: string;
  patientName: string;
  exerciseCount: number;
  onSubmit: (timeOfDay: SessionTimeOfDay, specificTime?: string, notes?: string) => Promise<void>;
}

const TIME_OF_DAY_OPTIONS: { value: SessionTimeOfDay; label: string; description: string }[] = [
  {
    value: 'morning',
    label: 'Morning',
    description: '6:00 AM - 12:00 PM',
  },
  {
    value: 'afternoon',
    label: 'Afternoon',
    description: '12:00 PM - 6:00 PM',
  },
  {
    value: 'evening',
    label: 'Evening',
    description: '6:00 PM - 10:00 PM',
  },
];

export default function ScheduleSessionModal({
  open,
  onClose,
  date,
  patientName,
  exerciseCount,
  onSubmit,
}: ScheduleSessionModalProps) {
  const [timeOfDay, setTimeOfDay] = useState<SessionTimeOfDay>('morning');
  const [useSpecificTime, setUseSpecificTime] = useState(false);
  const [specificTime, setSpecificTime] = useState('09:00');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    startTransition(async () => {
      try {
        await onSubmit(
          timeOfDay,
          useSpecificTime ? specificTime : undefined,
          notes.trim() || undefined
        );
        // Reset form
        setTimeOfDay('morning');
        setUseSpecificTime(false);
        setSpecificTime('09:00');
        setNotes('');
        onClose();
      } catch (err) {
        setError('Failed to schedule session. Please try again.');
      }
    });
  };

  const handleClose = () => {
    if (!pending) {
      onClose();
      // Reset form on close
      setTimeOfDay('morning');
      setUseSpecificTime(false);
      setSpecificTime('09:00');
      setNotes('');
      setError('');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl w-full max-w-lg shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-sr-line">
          <div>
            <h2 className="text-lg font-semibold text-sr-ink">Schedule Workout Session</h2>
            <p className="text-sm text-sr-body mt-1">
              {patientName} • {date} • {exerciseCount} exercise{exerciseCount !== 1 ? 's' : ''}
            </p>
          </div>
          <button
            onClick={handleClose}
            className="p-1 hover:bg-sr-shelf rounded"
            type="button"
            disabled={pending}
          >
            <X size={20} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
          {error && (
            <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          {/* Time of Day */}
          <div>
            <label className="block text-sm font-medium text-sr-body mb-3">
              When should the patient do this session? *
            </label>
            <div className="space-y-2">
              {TIME_OF_DAY_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={`flex items-start gap-3 p-3 border-2 rounded-lg cursor-pointer transition-colors ${
                    timeOfDay === option.value
                      ? 'border-sr-primary bg-sr-primary-soft'
                      : 'border-sr-line hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="timeOfDay"
                    value={option.value}
                    checked={timeOfDay === option.value}
                    onChange={(e) => setTimeOfDay(e.target.value as SessionTimeOfDay)}
                    className="mt-0.5 text-sr-primary focus:ring-sr-primary/30"
                    disabled={pending}
                  />
                  <div className="flex-1">
                    <div className="font-medium text-sr-ink">{option.label}</div>
                    <div className="text-sm text-sr-muted">{option.description}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Specific Time (Optional) */}
          <div>
            <label className="flex items-center gap-2 mb-2">
              <input
                type="checkbox"
                checked={useSpecificTime}
                onChange={(e) => setUseSpecificTime(e.target.checked)}
                className="rounded text-sr-primary focus:ring-sr-primary/30"
                disabled={pending}
              />
              <span className="text-sm font-medium text-sr-body">
                Set a specific time (optional)
              </span>
            </label>
            {useSpecificTime && (
              <input
                type="time"
                value={specificTime}
                onChange={(e) => setSpecificTime(e.target.value)}
                className="w-full px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
                disabled={pending}
              />
            )}
            <p className="text-xs text-sr-muted mt-1">
              {useSpecificTime
                ? 'The patient will see this exact time in their mobile app.'
                : 'The patient will see the time of day (morning/afternoon/evening).'}
            </p>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">
              Instructions for patient (optional)
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
              placeholder="e.g., Do these exercises before breakfast, rest 30 seconds between sets"
              rows={3}
              disabled={pending}
            />
          </div>

          {/* Buttons */}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="flex-1 px-4 py-2 text-sr-body border border-sr-control rounded-lg hover:bg-sr-shelf"
              disabled={pending}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2 bg-sr-primary text-white rounded-lg hover:bg-sr-primary-hover disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={pending}
            >
              {pending ? 'Scheduling...' : 'Schedule Session'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
