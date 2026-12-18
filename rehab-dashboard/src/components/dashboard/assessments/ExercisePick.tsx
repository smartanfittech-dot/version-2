'use client';

/**
 * The two halves of the exercise picker: a short row in the catalogue list,
 * and a picked exercise in the "To send" panel, where its dose is set:
 * counted reps or a timed hold, never both. In a workout plan it also gets
 * its sets and a note.
 */

import { useEffect, useRef, useState } from 'react';
import { Check, Minus, Plus, X } from '@/components/icons';
import { DEFAULT_HOLD_SECONDS, readMeasure } from '@/lib/rehab/prescription';
import type { Day0Exercise } from '@/lib/assessments/schema';

/** A picked exercise: what Day 0 sends, and a plan's note. */
export type Picked = Day0Exercise & { notes?: string };

export interface PickableExercise {
  exerciseId: string;
  name: string;
  muscle: string;
  position: string;
  image: string;
}

const Thumb = ({ src }: { src: string }) =>
  src ? <img src={src} alt="" className="h-8 w-8 shrink-0 rounded-md bg-sr-shelf object-contain" /> : <span className="h-8 w-8 shrink-0 rounded-md bg-sr-shelf" />;

const SentChip = ({ label }: { label: string }) => (
  <span className="rounded-full bg-sr-primary-soft px-2 py-0.5 text-[11px] font-semibold text-sr-primary-hover">{label}</span>
);

type Dose = Pick<Day0Exercise, 'reps' | 'useReps' | 'useTime' | 'timeLimit'>;

export interface Range {
  min: number;
  max: number;
  step: number;
  unit: string;
  label: string;
}

const REPS: Range = { min: 1, max: 100, step: 1, unit: 'reps', label: 'Reps' };
const HOLD: Range = { min: 5, max: 300, step: 5, unit: 'sec', label: 'Seconds to hold' };
const SETS: Range = { min: 1, max: 10, step: 1, unit: 'sets', label: 'Sets' };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** What the patient is asked to do, in a few words: "10 reps", "Hold 30 sec". */
export function doseLabel(ex: Partial<Dose>): string {
  return readMeasure(ex).useTime
    ? `Hold ${ex.timeLimit || DEFAULT_HOLD_SECONDS} sec`
    : `${ex.reps || 10} reps`;
}

/** Switching between reps and hold keeps the other number for switching back. */
function asHold(hold: boolean, ex: Day0Exercise): Dose {
  return hold
    ? { reps: ex.reps, useReps: false, useTime: true, timeLimit: ex.timeLimit || DEFAULT_HOLD_SECONDS }
    : { reps: ex.reps || 10, useReps: true, useTime: false, timeLimit: ex.timeLimit ?? null };
}

function Segmented({ hold, onHold }: { hold: boolean; onHold: (hold: boolean) => void }) {
  const option = (on: boolean, label: string, value: boolean) => (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={() => onHold(value)}
      className={`rounded-full px-3 py-1 text-xs font-semibold transition-all ${
        on ? 'bg-white text-sr-primary-hover shadow-sm' : 'text-sr-muted hover:text-sr-ink'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div role="radiogroup" aria-label="Measure by" className="inline-flex rounded-full bg-sr-primary/10 p-0.5">
      {option(!hold, 'Reps', false)}
      {option(hold, 'Hold', true)}
    </div>
  );
}

/** A number with − and + either side; it can be typed too, and is clamped when the box is left. */
export function Stepper({ value, range: r, onValue }: { value: number; range: Range; onValue: (n: number) => void }) {
  /** What is typed, while it is being typed: an empty box or a part-number is not corrected under the cursor. */
  const [draft, setDraft] = useState<string | null>(null);
  const set = (n: number) => onValue(clamp(Math.round(n) || r.min, r.min, r.max));
  const type = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 3);
    setDraft(digits);
    const n = parseInt(digits, 10);
    if (n >= r.min && n <= r.max) onValue(n);
  };
  const settle = () => {
    if (draft !== null) set(parseInt(draft, 10));
    setDraft(null);
  };
  const step = 'flex h-7 w-7 items-center justify-center rounded-full border border-sr-line bg-white text-sr-body transition-colors hover:border-sr-primary hover:text-sr-primary disabled:opacity-40';
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" className={step} onClick={() => set(value - r.step)} disabled={value <= r.min} aria-label={`Fewer ${r.unit}`}>
        <Minus size={13} />
      </button>
      <input
        type="text"
        inputMode="numeric"
        value={draft ?? String(value)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => type(e.target.value)}
        onBlur={settle}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        aria-label={r.label}
        className="w-11 rounded-md bg-transparent text-center text-base font-semibold tabular-nums text-sr-ink focus:bg-white focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
      />
      <button type="button" className={step} onClick={() => set(value + r.step)} disabled={value >= r.max} aria-label={`More ${r.unit}`}>
        <Plus size={13} />
      </button>
      <span className="w-9 text-xs font-medium text-sr-muted">{r.unit}</span>
    </div>
  );
}

/** One catalogue row: click to add it to the "To send" panel, or to take it off again. */
export function ExerciseRow({
  exercise,
  picked,
  sent,
  onToggle,
}: {
  exercise: PickableExercise;
  picked: boolean;
  /** The chip it carries - "Sent", "Day 0" - or null. */
  sent: string | null;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      onClick={onToggle}
      className={`flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors ${
        picked ? 'bg-sr-primary-soft' : 'hover:bg-sr-shelf'
      }`}
    >
      <Thumb src={exercise.image} />
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-sr-ink">{exercise.name}</span>
      {sent && <SentChip label={sent} />}
      <span className="hidden w-40 shrink-0 truncate text-right text-xs capitalize text-sr-muted sm:block">
        {[exercise.muscle, exercise.position].filter(Boolean).join(' · ')}
      </span>
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
          picked ? 'border-sr-primary bg-sr-primary text-white' : 'border-sr-line text-sr-muted'
        }`}
        aria-hidden
      >
        {picked ? <Check size={11} /> : <Plus size={11} />}
      </span>
    </button>
  );
}

/** A picked exercise in the "To send" panel, with its reps or hold - and in a plan, its sets and note. */
/** "3 sets of 10 reps", "1 set of a 30s hold". */
const prescription = (p: Picked, hold: boolean) =>
  `${p.sets} set${p.sets === 1 ? '' : 's'} of ${hold ? `a ${p.timeLimit || DEFAULT_HOLD_SECONDS}s hold` : `${p.reps} reps`}`;

export function PickedExercise({
  picked,
  sent,
  plan,
  locked = false,
  onDose,
  onRemove,
}: {
  picked: Picked;
  sent: string | null;
  plan: boolean;
  /** On the Program already: kept as prescribed. */
  locked?: boolean;
  onDose: (dose: Partial<Picked>) => void;
  onRemove: () => void;
}) {
  const hold = readMeasure(picked).useTime;
  /** A newly added exercise lands at the bottom of the panel: bring it into view. */
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => row.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), []);
  if (locked) {
    return (
      <li ref={row} className="rounded-xl border border-sr-line bg-white/60 p-2.5">
        <div className="flex items-center gap-2">
          <Thumb src={picked.image} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-sr-ink">{picked.name}</span>
          {sent && <SentChip label={sent} />}
        </div>
        <p className="mt-1.5 text-xs text-sr-muted">{prescription(picked, hold)}</p>
      </li>
    );
  }
  return (
    <li ref={row} className="ga-slide-in rounded-xl border border-sr-line bg-white p-2.5">
      <div className="flex items-center gap-2">
        <Thumb src={picked.image} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-sr-ink">{picked.name}</span>
        {sent && <SentChip label={sent} />}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${picked.name}`}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sr-muted transition-colors hover:bg-sr-red-soft hover:text-sr-red"
        >
          <X size={13} />
        </button>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <Segmented hold={hold} onHold={(h) => onDose(asHold(h, picked))} />
        <Stepper
          range={hold ? HOLD : REPS}
          value={hold ? picked.timeLimit || DEFAULT_HOLD_SECONDS : picked.reps}
          onValue={(n) => onDose(hold ? { ...asHold(true, picked), timeLimit: n } : { ...asHold(false, picked), reps: n })}
        />
      </div>
      {plan && (
        <>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-sr-muted">Sets</span>
            <Stepper range={SETS} value={picked.sets} onValue={(sets) => onDose({ sets })} />
          </div>
          <input
            type="text"
            value={picked.notes ?? ''}
            maxLength={200}
            onChange={(e) => onDose({ notes: e.target.value })}
            placeholder="Note for the patient (optional)"
            aria-label={`Note for ${picked.name}`}
            className="mt-2 w-full rounded-md border border-sr-line px-2 py-1.5 text-xs text-sr-body focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
          />
        </>
      )}
    </li>
  );
}
