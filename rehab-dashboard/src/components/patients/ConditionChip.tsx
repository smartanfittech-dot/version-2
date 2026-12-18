/**
 * A patient's condition, in the colour it keeps across their page: the
 * Sessions list's filter and column, and the replay's exercise list.
 */

import type { ConditionTag } from '@/lib/rehab/conditionOwners';

/** By `ConditionTag.tone`, wrapping round; red and amber are left to pain and attention. */
const TONES = [
  { dot: 'var(--color-sr-purple)', chip: 'bg-sr-purple-soft text-sr-purple' },
  { dot: 'var(--color-sr-blue)', chip: 'bg-sr-blue-soft text-sr-blue' },
  { dot: 'var(--color-sr-primary)', chip: 'bg-sr-primary-soft text-sr-primary' },
  { dot: 'var(--color-sr-green)', chip: 'bg-sr-green-soft text-sr-green' },
];

const toneOf = (tag: ConditionTag) => TONES[tag.tone % TONES.length];

/** The condition's colour as a CSS value, for a dot drawn outside Tailwind (the replay). */
export const conditionColour = (tag: ConditionTag) => toneOf(tag).dot;

export function ConditionDot({ tag }: { tag: ConditionTag }) {
  return <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: conditionColour(tag) }} />;
}

export function ConditionChip({ tag }: { tag: ConditionTag }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${toneOf(tag).chip}`}>
      {tag.name}
    </span>
  );
}
