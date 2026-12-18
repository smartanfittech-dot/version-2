/**
 * The Angles section's numbers: display.npz's figure tracks, the corrected
 * angles the phone prints on the body and the cards are read from, each
 * named as a physio names the movement. Nothing is measured here, only
 * renamed: a track drawn as a bend (0° straight) keeps its number; one drawn
 * as the angle at the joint (180° straight) reads 180 minus it; the ankle
 * reads from the shin square to the foot, as movements.json's does.
 */

import type { ClipDisplay, FigureTrack, Side } from './display';

/** Nearer straight than this a joint reads "Neutral", degrees (movements.json's NEUTRAL). */
export const NEUTRAL = 5;

/** A typical adult's reach, degrees (AAOS, as movements.json's MAPS): the bar's full length. */
const TYPICAL: Record<string, number> = { knee: 135, hip: 120, abduction: 45, ankle: 50, elbow: 150, shoulder: 180 };

/** What one track reads on one row: a movement and its degrees, or "Neutral". */
export interface Reading {
  movement: string;
  degrees: number;
}

/** `left_hip_flexion` -> {side: left, joint: hip, plane: flexion}; null for a name it can't read. */
export function trackParts(name: string): { side: Side; joint: string; plane: string | null } | null {
  const m = /^(left|right)_([a-z]+)(?:_([a-z]+))?$/.exec(name);
  return m ? { side: m[1] as Side, joint: m[2], plane: m[3] ?? null } : null;
}

const named = (x: number, plus: string, minus: string): Reading =>
  Math.abs(x) < NEUTRAL
    ? { movement: 'Neutral', degrees: Math.round(Math.abs(x)) }
    : { movement: x > 0 ? plus : minus, degrees: Math.round(Math.abs(x)) };

/**
 * One row's value in a physio's words. Abduction keeps the phone's word,
 * "Adduction" while the leg closes (its track's sign, DISPLAY_VALUES.md);
 * a signed hip below 0 is past straight, extension.
 */
export function clinical(track: FigureTrack, value: number): Reading | null {
  const parts = trackParts(track.name);
  if (!parts) return null;
  const { joint, plane } = parts;
  if (plane === 'abduction') return named(value, 'Abduction', 'Adduction');
  if (joint === 'ankle') return named(90 - (track.bend ? 180 - value : value), 'Dorsiflexion', 'Plantarflexion');
  if (joint === 'shoulder') return named(value, 'Elevation', 'Elevation');
  const flexion = track.bend ? Math.abs(value) : 180 - Math.abs(value);
  return named(value < 0 ? -flexion : flexion, 'Flexion', 'Extension');
}

/** One column of a rail: a take's track, its reading per row, and the degrees it covered. */
export interface RailCell {
  track: FigureTrack;
  readings: (Reading | null)[];
  span: { min: number; max: number };
}

/** One joint's rail: the left column and the right. */
export interface AngleRail {
  key: string;
  joint: string;
  left: RailCell | null;
  right: RailCell | null;
}

const railKey = (joint: string, plane: string | null) => (plane === 'abduction' ? 'abduction' : joint);

function railCell(d: ClipDisplay, track: FigureTrack): RailCell | null {
  const t = d.tracks[track.name];
  if (!t) return null;
  const readings = t.value.map((v, i) => (t.valid[i] && Number.isFinite(v) ? clinical(track, v / 10 ** t.dp) : null));
  const degrees = readings.flatMap((r) => (r ? [r.degrees] : []));
  return degrees.length ? { track, readings, span: { min: Math.min(...degrees), max: Math.max(...degrees) } } : null;
}

/** `d`'s tracks on `side`, by rail key, in the file's order. */
function sideCells(d: ClipDisplay | null, side: Side): Map<string, { joint: string; cell: RailCell }> {
  const out = new Map<string, { joint: string; cell: RailCell }>();
  for (const track of d?.figureTracks ?? []) {
    const parts = trackParts(track.name);
    const cell = parts?.side === side ? railCell(d as ClipDisplay, track) : null;
    if (parts && cell) out.set(railKey(parts.joint, parts.plane), { joint: parts.joint, cell });
  }
  return out;
}

/**
 * The rails: the left column reads `left`'s left-leg tracks and the right
 * column `right`'s right-leg ones, so a one-leg take's off leg is never shown
 * beside the other take. A single replay passes its one take as both. Every
 * track the body shows gets a rail, as on the phone; the left take's order
 * first.
 */
export function angleRails(left: ClipDisplay | null, right: ClipDisplay | null): AngleRail[] {
  const l = sideCells(left, 'left');
  const r = sideCells(right, 'right');
  return [...new Set([...l.keys(), ...r.keys()])].map((key) => ({
    key,
    joint: (l.get(key) ?? r.get(key))!.joint,
    left: l.get(key)?.cell ?? null,
    right: r.get(key)?.cell ?? null,
  }));
}

/** A rail's bar length, degrees: its joint's typical reach, or further if a side went past it. */
export function railScale(rail: AngleRail): number {
  const spans = [rail.left, rail.right].flatMap((c) => (c ? [c.span.max] : []));
  return Math.max(1, TYPICAL[rail.key] ?? 90, ...spans);
}

/** A column's reading on display row `row`, or null where it has none. */
export const readingAt = (cell: RailCell | null, row: number): Reading | null =>
  cell ? (cell.readings[Math.max(0, Math.min(row, cell.readings.length - 1))] ?? null) : null;

/* ---------- the figure's key points ---------- */

const SIDE_LETTER: Record<Side, string> = { left: 'L', right: 'R' };

/** The figure track `d` shows at joint key `key` (kneeL -> left_knee), abduction aside. */
function figureTrackAt(d: ClipDisplay, key: string): FigureTrack | null {
  return (
    d.figureTracks.find((t) => {
      const p = trackParts(t.name);
      return !!p && p.plane !== 'abduction' && sideKey(p.joint, p.side) === key;
    }) ?? null
  );
}

/** What the phone prints beside joint `key` on display row `row` (its corrected figure track), or null where it has none. */
export function figureValue(d: ClipDisplay | null, key: string, row: number): number | null {
  const track = d ? figureTrackAt(d, key) : null;
  const t = track ? d!.tracks[track.name] : undefined;
  if (!t || !t.value.length) return null;
  const r = Math.max(0, Math.min(row, t.value.length - 1));
  return t.valid[r] && Number.isFinite(t.value[r]) ? Math.round(t.value[r] / 10 ** t.dp) : null;
}

/** The joint keys with a figure track (kneeL, hipR, ...): the figure's lit key points. */
export function figureJointKeys(d: ClipDisplay | null): string[] {
  const keys = (d?.figureTracks ?? []).flatMap((t) => {
    const p = trackParts(t.name);
    return p ? [sideKey(p.joint, p.side)] : [];
  });
  return [...new Set(keys)];
}

/** The rig's key for a joint's side: ('knee', 'left') → kneeL. */
export const sideKey = (joint: string, side: Side) => `${joint}${SIDE_LETTER[side]}`;

/** The reverse of sideKey: kneeL → { joint: 'knee', side: 'left' }; null for a middle joint. */
export function keySide(key: string): { joint: string; side: Side } | null {
  const m = /^([a-z]+)([LR])$/.exec(key);
  return m ? { joint: m[1], side: m[2] === 'L' ? 'left' : 'right' } : null;
}
