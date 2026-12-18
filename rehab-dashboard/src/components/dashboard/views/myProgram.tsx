/**
 * Patient - "My Program".
 *
 * Read-only: today's exercises, as assigned by the patient's physiotherapist.
 * Nothing here is editable - that happens on the physio's own rehab-program
 * view.
 */

import { PageHeader, EmptyState, MUTED } from '../ui';
import { Panel } from '../widgets';
import { Calendar, Clock, Dumbbell } from '@/components/icons';
import { positionLabel } from '@/lib/rehab/positions';
import { muscleLabel } from '@/lib/rehab/muscles';
import { readMeasure, formatMMSS } from '@/lib/rehab/prescription';
import { ALL_TIME_OF_DAY, type SessionTimeOfDay } from '@/lib/rehab/sessionTiming';
import type { ProgramExercise, RehabProgram } from '@/lib/rehab/programs';

const SLOT_LABELS: Record<SessionTimeOfDay, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

function dateLabel(date: string): string {
  // Parsed as local, not UTC midnight, so the weekday never shifts a day back.
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

function ExerciseRow({ exercise }: { exercise: ProgramExercise }) {
  const { useReps, useTime } = readMeasure(exercise);

  return (
    <div className="flex items-center gap-4 px-4 py-3.5 border-b border-sr-line last:border-0">
      {exercise.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={exercise.image}
          alt=""
          className="h-12 w-12 object-contain rounded-lg border border-sr-line shrink-0"
          onError={(e) => {
            e.currentTarget.style.visibility = 'hidden';
          }}
        />
      ) : (
        <div className="h-12 w-12 rounded-lg bg-sr-shelf flex items-center justify-center shrink-0">
          <Dumbbell size={18} className="text-sr-muted" />
        </div>
      )}

      <div className="flex-1 min-w-0">
        <p className="font-medium text-sr-ink">{exercise.name}</p>
        <p className="text-xs mt-0.5" style={{ color: MUTED }}>
          {[muscleLabel(exercise.muscle), positionLabel(exercise.position)].filter(Boolean).join(' · ') || '—'}
        </p>
        {exercise.notes && (
          <p className="text-xs mt-1 italic" style={{ color: MUTED }}>
            {exercise.notes}
          </p>
        )}
      </div>

      <div className="text-right shrink-0">
        <p className="text-sm font-semibold text-sr-ink">
          {exercise.sets} {exercise.sets === 1 ? 'set' : 'sets'}
        </p>
        <p className="text-xs" style={{ color: MUTED }}>
          {useReps && `${exercise.reps ?? 0} reps`}
          {useReps && useTime && ' · '}
          {useTime && `hold ${formatMMSS(exercise.timeLimit ?? 0)}`}
        </p>
      </div>
    </div>
  );
}

export function MyProgramView({
  patientName,
  date,
  program,
}: {
  patientName: string;
  date: string;
  program: RehabProgram | null;
}) {
  const exercises = program?.exercises ?? [];
  const hasSlots = Object.values(program?.sessions ?? {}).some((rows) => rows && rows.length);

  return (
    <>
      <PageHeader title="My Program" description={`${patientName} · ${dateLabel(date)}`} />

      {!exercises.length ? (
        <EmptyState message="Nothing has been assigned for today yet." />
      ) : hasSlots ? (
        <div className="space-y-5">
          {ALL_TIME_OF_DAY.map((slot) => {
            const rows = program?.sessions[slot];
            if (!rows?.length) return null;
            return (
              <Panel key={slot} title={SLOT_LABELS[slot]} icon={Clock}>
                {rows.map((ex) => (
                  <ExerciseRow key={ex.instanceId} exercise={ex} />
                ))}
              </Panel>
            );
          })}
        </div>
      ) : (
        <Panel title="Today's exercises" icon={Calendar}>
          {exercises.map((ex) => (
            <ExerciseRow key={ex.instanceId} exercise={ex} />
          ))}
        </Panel>
      )}
    </>
  );
}
