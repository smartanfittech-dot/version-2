'use client';

/**
 * A condition's three answers: the injury as the physio types it, the injured
 * side, and the joint. The side decides which side every later measurement is
 * read on, so it is chosen, never guessed.
 */

import { INJURED_JOINTS, type InjuredSide } from '@/lib/assessments/schema';
import type { ConditionFields } from '@/app/dashboard/physio/calendar/actions';
import './initial-assessment.css';

const SIDES: { value: InjuredSide; label: string; icon: string }[] = [
  { value: 'left', label: 'Left', icon: '←' },
  { value: 'right', label: 'Right', icon: '→' },
  { value: 'both', label: 'Both', icon: '⇄' },
];

/** What is missing, for the shake and the message under the fields. */
export type Missing = 'name' | 'side' | null;

export function missingOf(f: ConditionFields): Missing {
  if (!f.condition.trim()) return 'name';
  return f.injuredSide ? null : 'side';
}

export const MISSING_TEXT: Record<'name' | 'side', string> = {
  name: 'Type the injury before going on.',
  side: 'Choose Left, Right or Both before going on.',
};

/** "ACL (L)": a condition as the window's header and the sent moment name it. */
export function conditionLabel(f: Pick<ConditionFields, 'condition' | 'injuredSide'>): string {
  const side = { left: ' (L)', right: ' (R)', both: ' (both)' }[f.injuredSide ?? 'left'];
  return f.condition.trim() + (f.injuredSide ? side : '');
}

const chip = (on: boolean) =>
  `min-h-9 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
    on ? 'border-sr-primary bg-sr-primary text-white' : 'border-sr-control bg-white text-sr-body hover:border-sr-primary/50'
  }`;

export default function ConditionForm({
  value,
  onChange,
  missing,
  shakeKey,
}: {
  value: ConditionFields;
  onChange: (next: ConditionFields) => void;
  /** Shown once Next has been pressed with something missing. */
  missing: Missing;
  /** Changes on each try, so the shake plays again. */
  shakeKey: number;
}) {
  const set = (patch: Partial<ConditionFields>) => onChange({ ...value, ...patch });
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor="ia-injury" className="text-sm font-semibold text-sr-ink">
          Injury
        </label>
        <input
          id="ia-injury"
          key={missing === 'name' ? `n${shakeKey}` : 'n'}
          value={value.condition}
          onChange={(e) => set({ condition: e.target.value })}
          placeholder="e.g. ACL tear, frozen shoulder"
          autoFocus
          className={`h-11.5 rounded-[10px] bg-white px-3.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-sr-primary/30 ${
            missing === 'name' ? 'ia-shake border-2 border-sr-red' : 'border border-sr-control'
          }`}
        />
      </div>
      <div
        key={missing === 'side' ? `s${shakeKey}` : 's'}
        className={`-m-2.5 flex flex-col gap-2 rounded-xl p-2.5 ${missing === 'side' ? 'ia-shake bg-sr-red-soft ring-2 ring-sr-red' : ''}`}
      >
        <span className="text-sm font-semibold text-sr-ink">
          Injured side <span className="text-[13px] font-normal text-sr-muted">· every measurement is read on this side</span>
        </span>
        <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Injured side">
          {SIDES.map((s) => {
            const on = value.injuredSide === s.value;
            return (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set({ injuredSide: s.value })}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border-2 transition-colors ${
                  on ? 'border-sr-primary bg-sr-primary-soft text-sr-primary-hover' : 'border-sr-line bg-white text-sr-body hover:border-sr-primary/40'
                }`}
              >
                <span className="text-xl leading-none">{s.icon}</span>
                <span className="text-sm font-semibold">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-sr-ink">Injured joint</span>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Injured joint">
          {INJURED_JOINTS.map((j) => (
            <button
              key={j}
              type="button"
              role="radio"
              aria-checked={value.injuredJoint === j}
              onClick={() => set({ injuredJoint: value.injuredJoint === j ? null : j })}
              className={chip(value.injuredJoint === j)}
            >
              {j}
            </button>
          ))}
        </div>
      </div>
      {missing && <p className="text-[13px] font-semibold text-sr-red">{MISSING_TEXT[missing]}</p>}
    </div>
  );
}
