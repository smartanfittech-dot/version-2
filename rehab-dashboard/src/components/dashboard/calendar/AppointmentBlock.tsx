'use client';

import type { SerializedAppointment } from '@/lib/appointments/schema';
import {
  APPOINTMENT_OUTCOME_COLORS,
  APPOINTMENT_TYPE_LABELS,
  appointmentOutcome,
  assessmentFormLabel,
} from '@/lib/appointments/schema';

interface AppointmentBlockProps {
  appointment: SerializedAppointment;
  patientName: string;
  onClick: () => void;
  compact?: boolean; // For month view
}

/**
 * One appointment on the calendar, coloured by how it went: green completed,
 * yellow not completed yet, red missed (including a visit whose time passed
 * without being completed). A cancelled visit stays on the grid, greyed and
 * struck through, so the slot's history is still readable.
 */
export default function AppointmentBlock({
  appointment,
  patientName,
  onClick,
  compact = false,
}: AppointmentBlockProps) {
  const outcome = appointmentOutcome(appointment);
  const colors = APPOINTMENT_OUTCOME_COLORS[outcome];
  const typeLabel = APPOINTMENT_TYPE_LABELS[appointment.type];
  const inactive = outcome === 'cancelled';
  // First and general assessments say where their form stands: not started, draft, completed.
  const formLabel =
    appointment.type === 'first_assessment' || appointment.type === 'general_assessment'
      ? assessmentFormLabel(appointment.assessmentStatus)
      : null;
  const title = `${patientName} · ${typeLabel} · ${appointment.startTime}, ${appointment.durationMinutes} min · ${colors.label.toLowerCase()}${
    formLabel ? ` · form: ${formLabel.toLowerCase()}` : ''
  }`;

  if (compact) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={`flex w-full items-center gap-1.5 truncate rounded-md border-l-[3px] px-1.5 py-0.5 text-left text-[11px] font-semibold transition-opacity hover:opacity-90 ${
          inactive ? 'line-through' : ''
        }`}
        style={{ backgroundColor: colors.soft, color: colors.softText, borderLeftColor: colors.bg }}
      >
        {appointment.startTime} {patientName}
        {appointment.assessmentStatus === 'completed' && ' ✓'}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="w-full rounded-lg border-l-4 px-2.5 py-1.5 text-left transition-opacity hover:opacity-90"
      style={{ backgroundColor: colors.soft, color: colors.softText, borderLeftColor: colors.bg }}
    >
      <p className={`flex items-center gap-1.5 truncate text-[13px] font-semibold leading-tight ${inactive ? 'line-through' : ''}`}>
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: colors.bg }} />
        {patientName}
      </p>
      <p className="truncate text-xs leading-tight opacity-80">
        {typeLabel} · {colors.label.toLowerCase()}
      </p>
      {formLabel && (
        <span
          className="mt-1 inline-flex items-center gap-1 rounded bg-black/5 px-1.5 py-0.5 text-[11px] font-semibold leading-none"
          style={{ color: colors.softText }}
        >
          {appointment.assessmentStatus === 'completed' ? '✓ ' : ''}
          {formLabel}
        </span>
      )}
    </button>
  );
}
