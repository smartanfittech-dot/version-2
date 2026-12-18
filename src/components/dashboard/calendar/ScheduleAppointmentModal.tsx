'use client';

import React, { useState, useTransition } from 'react';
import { X } from '@/components/icons';
import type {
  SerializedAppointment,
  AppointmentDraft,
  AppointmentType,
  RecurrenceType,
  DURATION_OPTIONS,
  TIME_SLOTS,
} from '@/lib/appointments/schema';
import type { ActionState, AppointmentEdit } from '@/app/dashboard/physio/calendar/actions';
import { APPOINTMENT_TYPE_LABELS } from '@/lib/appointments/schema';

const APPOINTMENT_TYPES: Array<{
  value: AppointmentType;
  label: string;
  color: string;
}> = [
  // Only in-clinic visits are booked here. Sessions and video check-ins are
  // no longer offered, though ones already on the calendar still show.
  { value: 'first_assessment', label: 'First assessment', color: 'bg-blue-500' },
  { value: 'general_assessment', label: 'General assessment', color: 'bg-green-600' },
  { value: 'review', label: 'Review', color: 'bg-purple-500' },
];

const REPEAT_LABELS: Record<RecurrenceType, string> = {
  once: 'Once',
  weekly: 'Weekly',
  '3x_week': '3× a week',
  custom: 'Custom',
};

const DURATIONS: typeof DURATION_OPTIONS = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 45, label: '45 min' },
  { value: 60, label: '1 hour' },
  { value: 90, label: '1.5 hours' },
  { value: 120, label: '2 hours' },
];

// Time slots across the whole day, 00:00 to 23:45, in 15-minute increments
const TIMES: readonly string[] = Array.from({ length: 24 * 4 }, (_, i) => {
  const hour = Math.floor(i / 4);
  const min = (i % 4) * 15;
  return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
});

interface ScheduleAppointmentModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (draft: AppointmentDraft) => Promise<ActionState>;
  patients: Array<{ uid: string; name: string; doctorUid: string }>;
  initialPatientUid?: string;
  /** The appointment type pre-selected when opening fresh - a first assessment, unless told otherwise (e.g. a review). */
  initialType?: AppointmentType;
  /** A date and start time picked on the calendar. */
  initialDate?: string;
  initialTime?: string;
  /** Opens the form on an existing appointment, to edit it instead. */
  editing?: SerializedAppointment;
  onUpdate?: (appointmentId: string, edit: AppointmentEdit) => Promise<ActionState>;
}

export default function ScheduleAppointmentModal({
  open,
  onClose,
  onSubmit,
  patients,
  initialPatientUid,
  initialType,
  initialDate,
  initialTime,
  editing,
  onUpdate,
}: ScheduleAppointmentModalProps) {
  const isEdit = Boolean(editing && onUpdate);
  const [patientUid, setPatientUid] = useState(editing?.patientUid ?? initialPatientUid ?? '');
  const [type, setType] = useState<AppointmentType>(editing?.type ?? initialType ?? 'first_assessment');
  const [date, setDate] = useState(editing?.date ?? initialDate ?? '');
  const [startTime, setStartTime] = useState(editing?.startTime ?? initialTime ?? '09:00');
  const [duration, setDuration] = useState(editing?.durationMinutes ?? 60);
  const [recurrence, setRecurrence] = useState<RecurrenceType>('once');
  const [customDays, setCustomDays] = useState<number[]>([1, 3, 5]); // Mon, Wed, Fri
  const [note, setNote] = useState(editing?.noteForPatient ?? '');
  const [notifyPatient, setNotifyPatient] = useState(true);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  if (!open) return null;

  const close = () => {
    setError('');
    onClose();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Validation
    if (!patientUid) return setError('Select a patient.');
    if (!date) return setError('Select a date.');

    if (isEdit && editing && onUpdate) {
      startTransition(async () => {
        const result = await onUpdate(editing.id, { date, startTime, durationMinutes: duration, type, noteForPatient: note });
        if (result.ok) close();
        else setError(result.message);
      });
      return;
    }

    const selectedPatient = patients.find((p) => p.uid === patientUid);
    if (!selectedPatient) return setError('Invalid patient selected.');

    startTransition(async () => {
      const draft: AppointmentDraft = {
        patientUid,
        doctorUid: selectedPatient.doctorUid,
        physioUid: null, // Will be set by server action
        date,
        startTime,
        durationMinutes: duration,
        type,
        noteForPatient: note.trim(),
        recurrence:
          recurrence === 'once'
            ? null
            : {
                type: recurrence,
                endDate: null, // Generate 4 weeks by default
                daysOfWeek: recurrence === 'custom' ? customDays : undefined,
              },
        notifyPatient,
      };

      const result = await onSubmit(draft);

      if (result.ok) close();
      else setError(result.message);
    });
  };

  const toggleCustomDay = (dayNum: number) => {
    setCustomDays((prev) =>
      prev.includes(dayNum)
        ? prev.filter((d) => d !== dayNum)
        : [...prev, dayNum].sort()
    );
  };

  const chosen = patients.find((p) => p.uid === patientUid);
  const firstName = chosen?.name.split(/\s+/)[0] ?? 'the patient';

  const label = 'mb-1.5 block text-sm font-semibold text-[#1A1F1E]';
  const field =
    'w-full rounded-lg border border-[#D5DCDA] bg-white px-3 py-2.5 text-sm text-[#1A1F1E] focus:border-[#10806C] focus:outline-none focus:ring-2 focus:ring-[#10806C]/20 disabled:bg-[#F7F9F8]';
  const segment = (active: boolean) =>
    `flex-1 rounded-md px-3 py-2 text-sm font-semibold transition-colors ${
      active ? 'bg-white text-[#0B6B5A] shadow-sm' : 'text-[#3F4745] hover:text-[#1A1F1E]'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2B27]/40 p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between px-6 pb-2 pt-5">
          <div>
            <h2 className="text-lg font-semibold text-[#1A1F1E]">
              {isEdit ? 'Edit appointment' : 'Schedule an appointment'}
            </h2>
            <p className="text-sm text-[#6B7572]">
              {isEdit
                ? `${chosen?.name ?? 'Patient'}${
                    editing?.notifyPatient ? ' · moving the date or time tells the patient' : ''
                  }`
                : chosen
                  ? `Booking a visit for ${chosen.name}`
                  : 'Book a visit for a patient on your caseload'}
            </p>
          </div>
          <button
            onClick={close}
            aria-label="Close"
            className="rounded-md p-1 text-[#6B7572] hover:bg-[#F3F6F5]"
            type="button"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-4 overflow-y-auto px-6 py-4">
            {/* Error Message */}
            {error && (
              <div className="rounded-lg bg-[#FDECEC] px-3 py-2 text-sm text-[#C8372D]">{error}</div>
            )}

            {/* Patient + Type */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_1.35fr]">
              <div>
                <label className={label}>Patient</label>
                <select
                  value={patientUid}
                  onChange={(e) => setPatientUid(e.target.value)}
                  className={field}
                  disabled={!!initialPatientUid || isEdit}
                >
                  <option value="">Select patient…</option>
                  {patients.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className={label}>Type</span>
                <div className="flex gap-1 rounded-lg bg-[#EEF2F1] p-1" role="radiogroup" aria-label="Type">
                  {[
                    ...APPOINTMENT_TYPES,
                    // An older session or video visit keeps its own type as a choice.
                    ...(editing && !APPOINTMENT_TYPES.some((t) => t.value === editing.type)
                      ? [{ value: editing.type, label: APPOINTMENT_TYPE_LABELS[editing.type], color: '' }]
                      : []),
                  ].map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      role="radio"
                      aria-checked={type === t.value}
                      onClick={() => setType(t.value)}
                      className={segment(type === t.value)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Date + Start + Length */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className={label}>Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  min={isEdit ? undefined : new Date().toISOString().split('T')[0]}
                  className={field}
                />
              </div>
              <div>
                <label className={label}>Start</label>
                <select value={startTime} onChange={(e) => setStartTime(e.target.value)} className={field}>
                  {TIMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={label}>Length</label>
                <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className={field}>
                  {DURATIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.value} minutes
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Recurrence - only when booking; an edit changes one visit */}
            {!isEdit && (
            <div>
              <span className={label}>Repeat</span>
              <div className="flex gap-1 rounded-lg bg-[#EEF2F1] p-1" role="radiogroup" aria-label="Repeat">
                {/* Once or chosen days: the fixed weekly patterns are not offered. */}
                {(['once', 'custom'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={recurrence === r}
                    onClick={() => setRecurrence(r)}
                    className={segment(recurrence === r)}
                  >
                    {REPEAT_LABELS[r]}
                  </button>
                ))}
              </div>

              {recurrence === 'custom' && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => toggleCustomDay(i + 1)}
                      className={`h-9 w-11 rounded-lg border text-xs font-semibold transition-colors ${
                        customDays.includes(i + 1)
                          ? 'border-[#10806C] bg-[#E3F3EF] text-[#0B6B5A]'
                          : 'border-[#D5DCDA] text-[#3F4745] hover:bg-[#F3F6F5]'
                      }`}
                    >
                      {day}
                    </button>
                  ))}
                </div>
              )}
            </div>

            )}

            {/* Note */}
            <div>
              <label className={label}>Note for {firstName}</label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder="Anything to bring or prepare for the visit"
                className={`${field} resize-none`}
              />
            </div>

            {/* Notify - only when booking; an edit notifies as the appointment already does */}
            {!isEdit && (
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#1A1F1E]">Notify {firstName}</p>
                <p className="text-xs text-[#6B7572]">App notification when you schedule</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notifyPatient}
                aria-label={`Notify ${firstName}`}
                onClick={() => setNotifyPatient((v) => !v)}
                className={`relative h-6 w-11 flex-shrink-0 rounded-full transition-colors ${
                  notifyPatient ? 'bg-[#10806C]' : 'bg-[#D5DCDA]'
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                    notifyPatient ? 'left-[22px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-2 border-t border-[#E3E8E6] bg-[#F7F9F8] px-6 py-4">
            <button
              type="button"
              onClick={close}
              className="rounded-lg border border-[#D5DCDA] bg-white px-4 py-2.5 text-sm font-semibold text-[#1A1F1E] hover:bg-[#F3F6F5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-[#10806C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0B6B5A] disabled:opacity-60"
            >
              {isEdit
                ? pending
                  ? 'Saving…'
                  : 'Save changes'
                : pending
                  ? 'Scheduling…'
                  : notifyPatient
                    ? 'Schedule and notify'
                    : 'Schedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
