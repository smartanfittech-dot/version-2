/**
 * Workout Session Block
 *
 * A home workout the physio scheduled from the planner, coloured like the
 * visits: green done, yellow still to do, red missed - including a day that
 * has passed without it being done. Outlined with a soft fill rather than
 * solid, so it reads as the patient's own exercise time, not a clinic visit.
 */

'use client';

import type { SerializedWorkoutSession } from './CalendarView';

const TONES = {
  completed: 'border-[#1D8A4A] bg-[#E6F6EC] text-[#17733D]',
  upcoming: 'border-[#F2B53A] bg-[#FDF3DC] text-[#7A5405]',
  missed: 'border-[#D64545] bg-[#FDECEC] text-[#B32F2F]',
  cancelled: 'border-[#D5DCDA] bg-[#F3F6F5] text-[#6B7572] line-through',
};

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface WorkoutSessionBlockProps {
  session: SerializedWorkoutSession;
  patientName: string;
  onClick?: () => void;
  compact?: boolean; // For month view
}

const TIME_OF_DAY_LABEL = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

export default function WorkoutSessionBlock({
  session,
  patientName,
  onClick,
  compact = false,
}: WorkoutSessionBlockProps) {
  const outcome =
    session.status === 'scheduled' ? (session.date < localToday() ? 'missed' : 'upcoming') : session.status;
  const mark = outcome === 'completed' ? ' ✓' : outcome === 'missed' ? ' ✗' : '';
  const exercises = `${session.exerciseCount} exercise${session.exerciseCount !== 1 ? 's' : ''}`;
  const when = session.specificTime ?? TIME_OF_DAY_LABEL[session.timeOfDay];

  const tone = `border transition-opacity hover:opacity-90 ${TONES[outcome]}`;

  if (compact) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={`${patientName} · home workout · ${exercises} · ${when}`}
        className={`w-full truncate rounded-md px-1.5 py-0.5 text-left text-[11px] font-semibold ${tone}`}
      >
        {patientName} · workout{mark}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={`${patientName} · home workout · ${exercises} · ${when} · ${outcome === 'upcoming' ? 'not completed' : outcome}`}
      className={`w-full rounded-lg px-2.5 py-1.5 text-left ${tone}`}
    >
      <p className="truncate text-[13px] font-semibold leading-tight">
        {patientName}
        {mark}
      </p>
      <p className="truncate text-xs leading-tight opacity-80">Home workout · {exercises}</p>
    </button>
  );
}
