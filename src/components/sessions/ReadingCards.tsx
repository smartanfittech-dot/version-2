/**
 * Reading cards — the report's cards from display.npz, as the patient app
 * prints them: each number as the pipeline rounded it, and when it happened.
 *
 * A card that draws something is a button. Tapping it shows it on the figure:
 * a still card ("Most bent knee angle") pauses the replay on the frame its
 * number was read on, with the angle drawn at the joint; a loop card (↻,
 * "Longest hold") plays the rows it was measured over, again and again.
 * Tapping it again lets it go (DISPLAY_VALUES.md "Tapping a card").
 */

'use client';

import React from 'react';
import {
  cardDraws,
  cardValueText,
  frameOf,
  unitOf,
  type ClipDisplay,
} from '@/lib/sessions/display';

export default function ReadingCards({
  display,
  frameCount,
  fps,
  selected,
  onSelect,
}: {
  display: ClipDisplay;
  /** The replay's frames, which a card's rows are converted to. */
  frameCount: number;
  fps: number;
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  if (!display.cards.length) return null;

  /** "frame 20 · 1.9s", as the replay's transport counts them. */
  const when = (row: number) => {
    const frame = frameOf(display, row, frameCount);
    return `frame ${frame + 1} · ${(frame / (fps || 1)).toFixed(1)}s`;
  };

  return (
    <div className="grid grid-cols-2 gap-2">
      {display.cards.map((c, k) => {
        const on = k === selected;
        const draws = cardDraws(c);
        const badge = !draws
          ? null
          : c.loop
            ? `↻ ${(frameOf(display, c.playStart, frameCount) / (fps || 1)).toFixed(1)}–${(
                frameOf(display, c.playEnd, frameCount) / (fps || 1)
              ).toFixed(1)}s`
            : when(c.frame);

        const body = (
          <>
            <span className="flex items-start justify-between gap-1.5">
              <span className="text-[10px] font-semibold uppercase leading-tight tracking-wide text-gray-500">
                {c.label}
              </span>
              {badge && (
                <span
                  className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-px text-[9.5px] font-semibold tabular-nums ${
                    on ? 'bg-sr-primary text-white' : 'bg-sr-primary-soft text-sr-primary-hover'
                  }`}
                >
                  {badge}
                </span>
              )}
            </span>
            <span className="mt-1 block text-xl font-bold leading-tight text-sr-ink tabular-nums">
              {cardValueText(c)}
              <span className="ml-0.5 text-xs font-medium text-gray-400">{unitOf(c.unit)}</span>
            </span>
            {c.note && (
              <span className="mt-0.5 block text-[10.5px] leading-snug text-gray-500" title={c.note}>
                {c.note}
              </span>
            )}
          </>
        );

        return draws ? (
          <button
            type="button"
            key={k}
            onClick={() => onSelect(k)}
            aria-pressed={on}
            title={on ? 'Let go' : c.loop ? 'Play it on the figure' : 'Show this moment on the figure'}
            className={`min-w-0 rounded-lg border px-3 py-2 text-left transition-colors ${
              on
                ? 'border-sr-primary bg-sr-primary-soft/60 ring-2 ring-sr-primary/25'
                : 'border-transparent bg-sr-shelf hover:border-sr-control'
            }`}
          >
            {body}
          </button>
        ) : (
          <div key={k} className="min-w-0 rounded-lg bg-sr-shelf px-3 py-2">
            {body}
          </div>
        );
      })}
    </div>
  );
}
