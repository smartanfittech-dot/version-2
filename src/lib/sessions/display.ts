/**
 * Clip display values — the numbers the patient app prints, from display.npz.
 *
 * The pipeline writes display.npz beside analysis.json:
 *
 *   gym_sessions/{uid}/{sessionId}/output/{clip}_analysis/display.npz
 *
 * It holds what the apps print, decided once by the pipeline (rehab_pipeline
 * docs/DISPLAY_VALUES.md): per-frame tracks ("knee", "hold_clock", ...) and
 * the report's cards — each card's number, the frame it was read on, the rows
 * tapping it plays, the joints it lights and the angle it draws. Showing these
 * rather than re-deriving them keeps the replay's cards and figure identical to
 * the app's, by construction.
 *
 * Version 2 (from 1 Oct 2026) carries every card. Version 1 (30 Sep) carries
 * only the heel, ankle and knee cards; they are read as still cards. Clips
 * analysed before either existed have no file, and the panel falls back to
 * analysis.json's readings.
 *
 * `buildDisplay` runs on the server (/api/sessions/display) over the decoded
 * arrays, so the browser gets a compact JSON; the rest is shared.
 *
 * Rows are the analysis's own frames, which are the replay's frames: both run
 * at the analysis rate (about 10 fps), so a card's `frame` is a replay frame.
 */

import type { TripleJointKey } from '@/lib/anim/kinematics';
import type { NpzValue } from './npz';

export type Side = 'left' | 'right';

/** A per-frame number: print `formatValue(value, dp)`, nothing where not valid. */
export interface DisplayTrack {
  value: number[];
  valid: boolean[];
  dp: number;
}

export type Vec3 = [number, number, number];

/** cm on a panel's axes. Bit a of `rel` set: coordinate a is an offset from
    the joint's own. `track` >= 0: the point moves, read off that point track. */
export interface DisplayPoint {
  q: Vec3;
  rel: number;
  track: number;
}

/** A line the card draws on the figure, besides its angle's wedge. */
export interface DisplayShape {
  /** line: through its points; gap: dashed, from the panel's joint to its point; ghost: the limb as it was on `frame`. */
  kind: 'line' | 'gap' | 'ghost';
  style: 'reference' | 'limit' | 'target';
  /** The row a ghost was taken on. */
  frame: number;
  points: DisplayPoint[];
}

/** The frame one joint was measured in: per row, its x, y, z axes (9 numbers,
    in the render's Y-up space) and the joint's own coordinates on them, cm. */
export interface DisplayPanel {
  joint: number;
  axes: number[];
  xyz: number[];
}

export interface DisplayCard {
  label: string;
  /** 'deg', 'cm', 's'. */
  unit: string;
  note: string;
  /** As stored: print `formatValue(value, dp)`. Null on a blank card. */
  value: number | null;
  dp: number;
  /** What it draws on the figure; 'none' draws nothing and is not clickable. */
  overlay: string;
  /** A loop card plays rows `playStart`-`playEnd`; a still card pauses on `frame`. */
  loop: boolean;
  /** The track the figure prints while the card is shown, and its live companion. */
  series: string;
  live: string;
  /** The row the number was read on, and the rows it was measured over. */
  frame: number;
  start: number;
  end: number;
  playStart: number;
  playEnd: number;
  /** The left leg's three engine slots, then the right's; -1 is none. */
  joints: [number[], number[]];
  /** The engine slot the card's measurements hang off (its panel), or -1. */
  panelJoint: number;
  /** Its panel in `ClipDisplay.panels`, or -1. */
  panel: number;
  /** Draws an angle wedge at its middle joint; `bend` sweeps from straight. */
  arc: { bend: boolean } | null;
  /** The other lines it draws: a height, a path, a gap, a ghost limb. */
  shapes: DisplayShape[];
}

/**
 * One angle the body shows with no card tapped (figure_track): `left_knee`,
 * `right_hip_flexion`, ... On the working leg it is the card's corrected
 * number; `bend` says 0° is straight, else it is the angle at the joint;
 * `below` is the word printed in place of the name's last below 0.
 */
export interface FigureTrack {
  name: string;
  bend: boolean;
  below: string;
}

export interface ClipDisplay {
  version: 1 | 2;
  fps: number;
  rows: number;
  /** The leg measured on each row; null where the file does not know. */
  side: (Side | null)[];
  tracks: Record<string, DisplayTrack>;
  cards: DisplayCard[];
  /** The card drawn while none is selected, or -1. */
  figure: number;
  /** The angles the body shows with no card tapped; [] before 10 Nov 2026. */
  figureTracks: FigureTrack[];
  panels: DisplayPanel[];
  /** Moving points the shapes follow, per row in their panel's cm. */
  points: { xyz: number[]; valid: boolean[] }[];
}

/* ---------- printing ---------- */

/** A stored number as printed: value / 10**dp, with dp decimals. */
export const formatValue = (value: number, dp: number) => (value / 10 ** dp).toFixed(dp);

/** A track's number on a row as printed, or null where it has none. */
export const trackText = (t: DisplayTrack | undefined, row: number) =>
  t?.valid[row] ? formatValue(t.value[row], t.dp) : null;

export const unitOf = (u?: string) => (!u || u === 'deg' ? '°' : u);

/** The card's number as printed, unit and all. */
export const cardValueText = (c: DisplayCard) => (c.value == null ? '—' : formatValue(c.value, c.dp));

/* ---------- angle table (left leg vs right leg, straight off display.npz) ---------- */

/** The working leg's colour and the other leg's, shared everywhere a leg's side is shown. */
export const WORK_LEG_COLOUR = '#1b9c76';
export const OTHER_LEG_COLOUR = '#3b6fd9';

export interface AngleRow {
  joint: string;
  /** Per display row (a replay frame); null where that leg was not measured on it. */
  left: (number | null)[];
  right: (number | null)[];
  decimals: number;
}

export interface AngleTableData {
  rows: AngleRow[];
  /** The working leg on each replay frame, or null (assessment clips: every frame is null). */
  sides: (Side | null)[];
}

/** "knee" -> "Knee", "big_toe" -> "Big toe". */
export function jointName(joint: string): string {
  if (!joint) return joint;
  return joint[0].toUpperCase() + joint.slice(1).replace(/_/g, ' ');
}

/**
 * Every joint the pipeline measured, left leg beside right, read straight off
 * display.npz's own tracks — nothing computed here. Clips since 10 Nov 2026
 * carry both legs (`left_knee`/`right_knee`, ...); older ones carry only the
 * working leg's track (`knee`), which goes in whichever column `side` names on
 * that row. Knee, hip, ankle first, the rest after in name order. A row with
 * no number anywhere is not worth a line. Null when the clip has nothing to
 * show (then an eye reading it stays hidden).
 *
 * Shared by the analysis panel's full table and the replay's floating
 * knee-angle cards, so both read the one set of numbers the same way.
 */
export function buildAngleTable(display: ClipDisplay): AngleTableData | null {
  const rowsN = display.rows;
  const idx = Array.from({ length: rowsN }, (_, i) => i);
  const dp = (name: string) => display.tracks[name]?.dp ?? 0;
  const valueOf = (name: string, i: number): number | null => {
    const t: DisplayTrack | undefined = display.tracks[name];
    if (!t || !t.valid[i]) return null;
    const v = t.value[i];
    return Number.isFinite(v) ? v / 10 ** t.dp : null;
  };
  const sideAt = (i: number): Side | null => display.side[i] ?? null;

  const paired = new Set<string>();
  for (const name of Object.keys(display.tracks)) {
    const m = /^(left|right)_(.+)$/.exec(name);
    if (m) paired.add(m[2]);
  }
  const first = ['knee', 'hip', 'ankle'];
  const ordered = [...first.filter((j) => paired.has(j)), ...[...paired].filter((j) => !first.includes(j)).sort()];

  const rows: AngleRow[] = [];
  for (const joint of ordered) {
    const l = `left_${joint}`;
    const r = `right_${joint}`;
    rows.push({
      joint,
      left: idx.map((i) => valueOf(l, i)),
      right: idx.map((i) => valueOf(r, i)),
      decimals: Math.max(dp(l), dp(r)),
    });
  }

  for (const joint of first) {
    if (paired.has(joint) || !(joint in display.tracks)) continue;
    rows.push({
      joint,
      left: idx.map((i) => (sideAt(i) === 'left' ? valueOf(joint, i) : null)),
      right: idx.map((i) => (sideAt(i) === 'right' ? valueOf(joint, i) : null)),
      decimals: dp(joint),
    });
  }

  const kept = rows.filter((r) => r.left.some((v) => v !== null) || r.right.some((v) => v !== null));
  if (!kept.length) return null;

  return { rows: kept, sides: idx.map(sideAt) };
}

/** Whether tapping the card shows anything on the figure. */
export const cardDraws = (c: DisplayCard) => c.overlay !== 'none';

/* ---------- decoding (server) ---------- */

const arr = <T,>(raw: Record<string, NpzValue>, key: string): T[] => {
  const v = raw[key];
  return (Array.isArray(v) ? v : v === undefined ? [] : [v]) as T[];
};
const scalar = (raw: Record<string, NpzValue>, key: string, fallback: number) => {
  const v = raw[key];
  return typeof v === 'number' ? v : Array.isArray(v) && typeof v[0] === 'number' ? v[0] : fallback;
};

function tracksOf(raw: Record<string, NpzValue>): Record<string, DisplayTrack> {
  const out: Record<string, DisplayTrack> = {};
  for (const key of Object.keys(raw)) {
    if (!key.endsWith('_valid') || key.startsWith('ptrack')) continue;
    const name = key.slice(0, -'_valid'.length);
    if (!Array.isArray(raw[name])) continue;
    out[name] = { value: arr<number>(raw, name), valid: arr<boolean>(raw, key), dp: scalar(raw, `${name}_dp`, 0) };
  }
  return out;
}

// Engine (SMPL-24) slots of each leg: hip, knee, ankle, foot.
const LEG_SLOTS = { left: [1, 4, 7, 10], right: [2, 5, 8, 11] } as const;
const ARC_KIND = 0; // geo_kind: 0 arc, 1 line, 2 gap, 3 ghost
const KINDS = [null, 'line', 'gap', 'ghost'] as const;
const STYLES = ['reference', 'limit', 'target'] as const;

/** Four decimals: a tenth of a millimetre on cm, plenty for drawing, and a third of the JSON. */
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

function fromV2(raw: Record<string, NpzValue>): ClipDisplay {
  const labels = arr<string>(raw, 'card_label');
  const num = (key: string) => arr<number>(raw, key);
  const str = (key: string) => arr<string>(raw, key);
  const joints = num('card_joints');
  const geo = num('card_geo');
  const geoKind = num('geo_kind');
  const geoValue = num('geo_value');
  const panelName = str('panel_name');
  const panelJoint = num('panel_joint');
  const cardPanel = str('card_panel');
  const rows = arr<number>(raw, 'frame_idxs').length;
  const geoPoints = num('geo_points');
  const geoStyle = num('geo_style');
  const geoFrame = num('geo_frame');
  const [ptX, ptY, ptZ, ptRel, ptTrack] = ['pt_x', 'pt_y', 'pt_z', 'pt_rel', 'pt_track'].map(num);

  // The file's axes are in the .anim.bin's space, Y down; the replay draws in
  // it flipped to Y up as (x, -y, -z) (jointAt), so every axis flips the same.
  const panelAxes = num('panel_axes');
  const panelXyz = num('panel_xyz');
  const panels: DisplayPanel[] = panelName.map((_, p) => ({
    joint: panelJoint[p] ?? -1,
    axes: panelAxes.slice(p * rows * 9, (p + 1) * rows * 9).map((v, i) => r4(i % 3 ? -v : v)),
    xyz: panelXyz.slice(p * rows * 3, (p + 1) * rows * 3).map(r4),
  }));
  const ptrackXyz = num('ptrack_xyz');
  const ptrackValid = arr<boolean>(raw, 'ptrack_valid');
  const points = str('ptrack_name').map((_, t) => ({
    xyz: ptrackXyz.slice(t * rows * 3, (t + 1) * rows * 3).map(r4),
    valid: ptrackValid.slice(t * rows, (t + 1) * rows),
  }));

  const cards: DisplayCard[] = labels.map((label, k) => {
    // The card's arc, if it draws one: its geo_value says whether it is bend.
    let arc: DisplayCard['arc'] = null;
    const shapes: DisplayShape[] = [];
    for (let g = geo[k]; g < geo[k + 1]; g++) {
      if (geoKind[g] === ARC_KIND) {
        arc = { bend: geoValue[g] === 1 };
        continue;
      }
      const kind = KINDS[geoKind[g]];
      const style = STYLES[geoStyle[g]];
      // A shape this viewer does not know is left off rather than drawn wrong.
      if (!kind || !style) continue;
      const pts: DisplayPoint[] = [];
      for (let q = geoPoints[g]; q < geoPoints[g + 1]; q++) {
        pts.push({ q: [r4(ptX[q]), r4(ptY[q]), r4(ptZ[q])], rel: ptRel[q], track: ptTrack[q] });
      }
      shapes.push({ kind, style, frame: geoFrame[g], points: pts });
    }
    const panel = cardPanel[k] ? panelName.indexOf(cardPanel[k]) : -1;
    return {
      label,
      unit: str('card_unit')[k] ?? '',
      note: str('card_note')[k] ?? '',
      value: arr<boolean>(raw, 'card_has_value')[k] ? num('card_value')[k] : null,
      dp: num('card_dp')[k] ?? 0,
      overlay: str('card_overlay')[k] ?? 'none',
      loop: num('card_mode')[k] === 1,
      series: str('card_series')[k] ?? '',
      live: str('card_live')[k] ?? '',
      frame: num('card_frame')[k] ?? 0,
      start: num('card_start')[k] ?? 0,
      end: num('card_end')[k] ?? 0,
      playStart: num('card_play_start')[k] ?? 0,
      playEnd: num('card_play_end')[k] ?? 0,
      joints: [joints.slice(6 * k, 6 * k + 3), joints.slice(6 * k + 3, 6 * k + 6)],
      panelJoint: panel >= 0 ? (panelJoint[panel] ?? -1) : -1,
      panel,
      arc,
      shapes,
    };
  });

  return {
    version: 2,
    fps: scalar(raw, 'fps', 10),
    rows,
    side: sidesOf(raw),
    tracks: tracksOf(raw),
    cards,
    figure: scalar(raw, 'figure_card', -1),
    figureTracks: arr<string>(raw, 'figure_track').map((name, k) => ({
      name,
      bend: !!arr<boolean>(raw, 'figure_bend')[k],
      below: arr<string>(raw, 'figure_below')[k] ?? '',
    })),
    panels,
    points,
  };
}

/**
 * Version 1 has each card's label, series, value and frame, and nothing about
 * how to draw it. Its three cards are the heel's height and the ankle's and
 * knee's angles, so they are drawn as the version 2 ones are: an angle's
 * wedge at its joint, the heel's height printed at the ankle.
 */
function fromV1(raw: Record<string, NpzValue>): ClipDisplay {
  const tracks = tracksOf(raw);
  const series = arr<string>(raw, 'card_series');
  const cards: DisplayCard[] = arr<string>(raw, 'card_label').map((label, k) => {
    const s = series[k] ?? '';
    const frame = arr<number>(raw, 'card_frame')[k] ?? 0;
    const tri = (leg: 'left' | 'right') =>
      s === 'knee' ? LEG_SLOTS[leg].slice(0, 3) : s === 'ankle' ? LEG_SLOTS[leg].slice(1, 4) : [-1, -1, -1];
    return {
      label,
      unit: s === 'heel' ? 'cm' : 'deg',
      note: '',
      value: arr<number>(raw, 'card_value')[k] ?? null,
      dp: tracks[s]?.dp ?? 0,
      overlay: s ? 'arc' : 'none',
      loop: false,
      series: s,
      live: '',
      frame,
      start: frame,
      end: frame,
      playStart: frame,
      playEnd: frame,
      joints: [tri('left'), tri('right')],
      // The heel's height hangs off the ankle.
      panelJoint: s === 'heel' ? -2 : -1,
      panel: -1,
      shapes: [],
      // Version 1 does not flag bend; its label does ("Max knee bend" holds
      // bend, 0° straight; "Most bent knee angle" holds θ, 180° straight).
      arc: s === 'knee' || s === 'ankle' ? { bend: /\bbend\b/i.test(label) } : null,
    };
  });

  return {
    version: 1,
    fps: scalar(raw, 'fps', 10),
    rows: arr<number>(raw, 'frame_idxs').length,
    side: sidesOf(raw),
    tracks,
    cards,
    figure: -1,
    figureTracks: [],
    panels: [],
    points: [],
  };
}

function sidesOf(raw: Record<string, NpzValue>): (Side | null)[] {
  return arr<number>(raw, 'side').map((s) => (s === 0 ? 'left' : s === 1 ? 'right' : null));
}

/** The decoded arrays of a display.npz, as the browser reads them. */
export function buildDisplay(raw: Record<string, NpzValue>): ClipDisplay {
  const version = scalar(raw, 'version', 0);
  if (version === 2) return fromV2(raw);
  if (version === 1) return fromV1(raw);
  throw new Error(`display.npz version ${version} is not one this viewer reads`);
}

/* ---------- loading (browser) ---------- */

/**
 * Bump when buildDisplay starts reading something new: the endpoint is cached
 * a day (the file never changes), so browsers would keep the old decoding.
 * 2: figureTracks (17 Dec 2026).
 */
const DISPLAY_SHAPE = 2;

export const displayUrl = (animPath: string) =>
  `/api/sessions/display?path=${encodeURIComponent(animPath)}&v=${DISPLAY_SHAPE}`;

const cache = new Map<string, Promise<ClipDisplay | null>>();

/** A clip's display values, or null when the pipeline wrote none. */
export function loadClipDisplay(animPath: string): Promise<ClipDisplay | null> {
  const cached = cache.get(animPath);
  if (cached) return cached;
  const task = (async (): Promise<ClipDisplay | null> => {
    try {
      const res = await fetch(displayUrl(animPath));
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as ClipDisplay;
    } catch (err) {
      console.warn(`[sessions] display values for ${animPath} failed to load`, err);
      return null;
    }
  })();
  cache.set(animPath, task);
  // Not there yet (still being analysed): asked again next time.
  task.then((d) => d === null && cache.delete(animPath));
  return task;
}

/* ---------- the figure ---------- */

/** One frame of what the figure shows: a joint, maybe a wedge, and a pill. */
export interface GaugeFrame {
  /** The joint the pill (and wedge) sits on. */
  joint: TripleJointKey;
  /** Draw the angle wedge through the joint's triple. */
  arc: boolean;
  /** Small word before the number, e.g. "knee", "held". */
  caption: string;
  /** The number as printed, e.g. "161", "1.3". */
  value: string;
  unit: string;
  /** A second, live reading under it, e.g. "rep 2 ↑ 3.4s"; empty for none. */
  sub: string;
  /** Green/orange/red, for a reading that judges itself (the knee gauge's peak); absent elsewhere. */
  tone?: 'ok' | 'moderate' | 'bad';
}

/**
 * What the figure draws on each frame, or null where it draws nothing. The
 * stage reads it every frame without re-rendering React.
 */
export interface FigureGauge {
  /** Sweep the wedge from straight (bend, 0° straight) or show the joint's angle. */
  bend: boolean;
  /** The reading's own name ("Max Knee Bend"), over the joint word and its number; empty for the default knee gauge. */
  title: string;
  frames: (GaugeFrame | null)[];
  /** The card's other lines, placed on the live body every frame. */
  lines: FigureLine[];
  /** The card's own trajectory (card_overlay.js's drawTrail), or null for none. */
  trail: CardTrail | null;
}

/**
 * A reading card's trajectory, replay-frame by replay-frame: the app's own
 * `drawTrail` (card_overlay.js) in two flat tones rather than a gradient — dim
 * outside the reading's own window, bright inside it, with a dot where the
 * number was read.
 */
export interface CardTrail {
  /** The arc's far joint, or the panel's own anchor - the limb that moved. */
  joint: TripleJointKey;
  /** The whole path's span: the card's own play window, the rep it sits in, or the whole clip. */
  loFrame: number;
  hiFrame: number;
  /** The reading's own window - drawn bright; the rest of the path dim. */
  hotStart: number;
  hotEnd: number;
  /** The frame the number was read on - a bright dot there. */
  readFrame: number;
}

/**
 * Where joints are, for placing a line: `live` on the frame being shown,
 * `stored` on another frame of the clip. Both take engine slots and return
 * render-space metres, or null for a slot the rig does not have.
 */
export interface PoseReader {
  live: (slot: number) => Vec3 | null;
  stored: (slot: number, frame: number) => Vec3 | null;
}

export interface FigureLine {
  style: DisplayShape['style'] | 'ghost';
  dashed: boolean;
  /** How many points `points` gives: one is a dot, a dashed line takes two. */
  count: number;
  /** The line's points on a replay frame, or null where it is not drawn. */
  points: (frame: number, pose: PoseReader) => Vec3[] | null;
}

// Engine slot -> the angle point whose middle joint it is.
const SLOT_JOINT: Record<number, TripleJointKey> = {
  1: 'hipL',
  2: 'hipR',
  4: 'kneeL',
  5: 'kneeR',
  7: 'ankleL',
  8: 'ankleR',
};

// The range rows' tracks, printed under their own name ("ankle 106°").
const RANGE_ROWS = ['knee', 'hip', 'heel', 'ankle'];
// The card tracks' words on the figure (DISPLAY_VALUES.md "Per-frame tracks").
const CAPTION: Record<string, string> = {
  hold_clock: 'held',
  top_clock: 'held',
  tempo_avg: 'mean',
  offline: 'off line',
  sway: 'sideways',
  sway_total: 'spread',
  drift: 'drift',
  hip_travel: 'travel',
};

/** "rep 2 ↑": the rep a row is in and which way it is going. */
function caption(d: ClipDisplay, track: string, row: number) {
  if (track === 'tempo_clock') {
    const rep = trackText(d.tracks.tempo_rep, row);
    const phase = trackText(d.tracks.tempo_phase, row);
    return rep == null ? '' : `rep ${rep}${phase == null ? '' : phase === '1' ? ' ↑' : ' ↓'}`;
  }
  return CAPTION[track] ?? (RANGE_ROWS.includes(track) ? track : '');
}

/** A replay frame's row in the display, and back - the same when both are the analysis's frames. */
export const rowOf = (d: ClipDisplay, frame: number, frameCount: number) =>
  d.rows === frameCount || frameCount <= 1
    ? Math.round(frame)
    : Math.round((frame / (frameCount - 1)) * (d.rows - 1));
export const frameOf = (d: ClipDisplay, row: number, frameCount: number) =>
  d.rows === frameCount || d.rows <= 1 ? row : Math.round((row / (d.rows - 1)) * (frameCount - 1));

/**
 * The frames a card's path covers (card_overlay.js's `trailWindow`): its own
 * play window if it has one wide enough to draw, else the rep its reading
 * frame sits in, else the whole clip. In rows.
 */
function trailWindowRows(d: ClipDisplay, c: DisplayCard, repRows: [number, number][]): [number, number] {
  let lo = c.playStart;
  let hi = c.playEnd;
  if (hi - lo < 2) {
    const hit = repRows.find(([s, e]) => c.frame >= s && c.frame <= e);
    if (hit) [lo, hi] = hit;
    else {
      lo = 0;
      hi = d.rows - 1;
    }
  }
  return [Math.max(0, lo), Math.min(d.rows - 1, hi)];
}

/**
 * The frames a card plays over when it is tapped (side_focus.dart's window):
 * `at` the frame its number was read on, `from`-`to` its play window, the rep
 * `at` sits in, or the whole clip.
 */
export function cardWindow(
  d: ClipDisplay,
  c: DisplayCard,
  frameCount: number,
  reps: { startFrame: number; endFrame: number }[] = []
): { from: number; at: number; to: number } {
  const repRows: [number, number][] = reps.map((r) => [rowOf(d, r.startFrame, frameCount), rowOf(d, r.endFrame, frameCount)]);
  const [lo, hi] = trailWindowRows(d, c, repRows);
  const at = frameOf(d, c.frame, frameCount);
  return { from: Math.min(frameOf(d, lo, frameCount), at), at, to: Math.max(frameOf(d, hi, frameCount), at) };
}

/** The card's own trajectory, or null where it has no joint to trace one through. */
function cardTrailOf(
  d: ClipDisplay,
  c: DisplayCard,
  frameCount: number,
  reps: { startFrame: number; endFrame: number }[]
): CardTrail | null {
  const side = d.side.find((s) => s != null) ?? null;
  if (!side) return null;

  const tri = c.joints[side === 'left' ? 0 : 1];
  const joint = c.arc
    ? tri.every((j) => j >= 0)
      ? (SLOT_JOINT[tri[2]] ?? null)
      : null
    : (SLOT_JOINT[c.panelJoint === -2 ? (side === 'left' ? 7 : 8) : c.panelJoint] ?? null);
  if (!joint) return null;

  const repRows: [number, number][] = reps.map((r) => [
    rowOf(d, r.startFrame, frameCount),
    rowOf(d, r.endFrame, frameCount),
  ]);
  const [loRow, hiRow] = trailWindowRows(d, c, repRows);
  if (hiRow - loRow < 1) return null;

  return {
    joint,
    loFrame: frameOf(d, loRow, frameCount),
    hiFrame: frameOf(d, hiRow, frameCount),
    hotStart: frameOf(d, Math.max(loRow, c.start), frameCount),
    hotEnd: frameOf(d, Math.min(hiRow, c.end), frameCount),
    readFrame: frameOf(d, c.frame, frameCount),
  };
}

/**
 * One card on the figure: its middle joint lit with the angle (an arc card)
 * or its track printed at the joint its measurements hang off. On a row whose
 * leg the file does not know, nothing is drawn (DISPLAY_VALUES.md "File").
 */
export function cardGauge(
  d: ClipDisplay,
  c: DisplayCard,
  frameCount: number,
  reps: { startFrame: number; endFrame: number }[] = []
): FigureGauge | null {
  if (!cardDraws(c)) return null;
  const series = d.tracks[c.series];
  const live = c.live ? d.tracks[c.live] : undefined;

  const frames = Array.from({ length: frameCount }, (_, frame): GaugeFrame | null => {
    const row = rowOf(d, frame, frameCount);
    const side = d.side[row];
    if (side == null) return null;

    const tri = c.joints[side === 'left' ? 0 : 1];
    const middle = tri.every((j) => j >= 0) ? SLOT_JOINT[tri[1]] : undefined;
    // Where the pill goes when there is no wedge: the card's panel joint, on
    // the row's leg (version 1's heel height hangs off the ankle).
    const anchorSlot = c.panelJoint === -2 ? (side === 'left' ? 7 : 8) : c.panelJoint;
    const anchor = SLOT_JOINT[anchorSlot] ?? middle;

    const value = trackText(series, row);
    const sub = trackText(live, row);
    const joint = c.arc ? middle : anchor;
    if (!joint || (value == null && sub == null)) return null;

    return {
      joint,
      arc: !!c.arc && !!middle && value != null,
      caption: caption(d, c.series, row),
      value: value ?? '',
      unit: value == null ? '' : unitOf(c.unit),
      sub: sub == null ? '' : `${caption(d, c.live, row)} ${sub}${unitOf(c.unit)}`.trim(),
    };
  });

  return {
    bend: c.arc?.bend ?? false,
    title: c.label,
    frames,
    lines: cardLines(d, c, frameCount),
    trail: cardTrailOf(d, c, frameCount, reps),
  };
}

/*
 * A shape's point on `row` in render space (metres): the contract's
 * J + ((q - j)·E) / 100, with J where the panel's joint is drawn now, so a gap
 * from the joint is exactly its printed number. Null where a moving point has
 * no position.
 */
function world(d: ClipDisplay, panel: DisplayPanel, row: number, pt: DisplayPoint, J: Vec3): Vec3 | null {
  const j = panel.xyz.slice(row * 3, row * 3 + 3);
  const E = panel.axes.slice(row * 9, row * 9 + 9);
  if (j.length < 3 || E.length < 9) return null;
  let q: number[] = pt.q.map((v, a) => (pt.rel & (1 << a) ? j[a] + v : v));
  if (pt.track >= 0) {
    const t = d.points[pt.track];
    if (!t?.valid[row]) return null;
    q = t.xyz.slice(row * 3, row * 3 + 3);
  }
  const out: Vec3 = [J[0], J[1], J[2]];
  for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) out[c] += ((q[a] - j[a]) * E[a * 3 + c]) / 100;
  return out;
}

const every = (pts: (Vec3 | null)[]): Vec3[] | null => (pts.every(Boolean) ? (pts as Vec3[]) : null);

/** A card's non-arc shapes as lines on the body (web 1's analysis/overlay.ts). */
function cardLines(d: ClipDisplay, c: DisplayCard, frameCount: number): FigureLine[] {
  const panel = c.panel >= 0 ? d.panels[c.panel] : undefined;
  /** The row a frame shows, or null on a row whose leg the file does not know - nothing is drawn there. */
  const known = (frame: number) => {
    const row = rowOf(d, frame, frameCount);
    return d.side[row] == null ? null : row;
  };

  return c.shapes.flatMap((s): FigureLine[] => {
    if (s.kind === 'ghost') {
      // The card's middle-to-third bone as it was on its row, hung from the middle joint now.
      const then = frameOf(d, s.frame, frameCount);
      return [
        {
          style: 'ghost',
          dashed: false,
          count: 2,
          points: (frame, pose) => {
            const row = known(frame);
            if (row == null) return null;
            const t = c.joints[d.side[row] === 'left' ? 0 : 1];
            if (!t.every((j) => j >= 0)) return null;
            const mid = pose.live(t[1]);
            const end = pose.stored(t[2], then);
            const start = pose.stored(t[1], then);
            if (!mid || !end || !start) return null;
            return [mid, [mid[0] + end[0] - start[0], mid[1] + end[1] - start[1], mid[2] + end[2] - start[2]]];
          },
        },
      ];
    }
    if (!panel || !s.points.length) return [];
    const at = (row: number, pose: PoseReader, p: DisplayPoint) => {
      const J = pose.live(panel.joint);
      return J ? world(d, panel, row, p, J) : null;
    };
    return s.kind === 'gap'
      ? [
          {
            style: s.style,
            dashed: true,
            count: 2,
            points: (frame, pose) => {
              const row = known(frame);
              return row == null ? null : every([pose.live(panel.joint), at(row, pose, s.points[0])]);
            },
          },
        ]
      : [
          {
            style: s.style,
            dashed: false,
            count: s.points.length,
            points: (frame, pose) => {
              const row = known(frame);
              return row == null ? null : every(s.points.map((p) => at(row, pose, p)));
            },
          },
        ];
  });
}

/** A rep's quality, to the gauge's own tone (joint-gauge/JOINT_GAUGE.md's severity colours). */
const REP_TONE: Record<string, GaugeFrame['tone']> = { good: 'ok', moderate: 'moderate', poor: 'bad' };

/**
 * The knee gauge from analysis.json (`KneeGauge`), drawn live on every frame
 * that has a finite reading, so the reviewer always sees the current bend -
 * toned green/orange/red near a rep's peak (how far the knee actually
 * reached), plain everywhere else. `reps`/`repQuality` are optional and line
 * up by index; without them (or outside any rep), every finite frame is
 * still shown, with no tone.
 */
export function kneeFigureGauge(
  gauge: { side: 'l' | 'r'; bend: boolean; degrees: number[] } | null,
  reps: { startFrame: number; endFrame: number; peakFrame: number }[] = [],
  repQuality: string[] = [],
  /** How many degrees short of the peak still counts as "at" it, for the tone. */
  peakToleranceDeg = 4
): FigureGauge | null {
  if (!gauge) return null;
  const { degrees, side, bend } = gauge;
  const joint: TripleJointKey = side === 'l' ? 'kneeL' : 'kneeR';
  const frames: (GaugeFrame | null)[] = degrees.map(() => null);
  const show = (f: number, deg: number, tone?: GaugeFrame['tone']) => {
    frames[f] = { joint, arc: true, caption: 'knee', value: String(Math.round(deg)), unit: '°', sub: '', tone };
  };

  degrees.forEach((deg, f) => {
    if (Number.isFinite(deg)) show(f, deg);
  });

  reps.forEach((rep, i) => {
    const peakIdx = Math.max(0, Math.min(degrees.length - 1, rep.peakFrame));
    const peakDeg = degrees[peakIdx];
    if (!Number.isFinite(peakDeg)) return;
    const tone = REP_TONE[repQuality[i]];
    const s = Math.max(0, rep.startFrame);
    const e = Math.min(degrees.length - 1, rep.endFrame);
    for (let f = s; f <= e; f++) {
      const deg = degrees[f];
      if (Number.isFinite(deg) && deg >= peakDeg - peakToleranceDeg) show(f, deg, tone);
    }
  });

  return { bend, title: '', frames, lines: [], trail: null };
}
