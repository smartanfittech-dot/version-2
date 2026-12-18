/**
 * Reach maps — the per-joint range-of-motion the pipeline measures on a
 * digital-goniometer recording, read from movements.json. Ported from the
 * patient app's own reader (features/replay/data/codec/reach_codec.dart,
 * domain/entities/reach_map.dart, presentation/goniometer/goniometer.dart),
 * so the web portal reads exactly what the app does.
 *
 * The pipeline writes movements.json beside analysis.json and display.npz:
 *
 *   gym_sessions/{uid}/{sessionId}/output/{clip}_analysis/movements.json
 *
 *   version      1
 *   frame_idxs   [0, 3, 6]          each row's source-video frame
 *   maps[]       {joint, movements: {way: {name, typical}},
 *                 sides: {left | right | body:
 *                   {reached: {way: deg | null},
 *                    live:    {degrees: [..], way: [way | null, ..]},
 *                    tracks:  {up | out | turn_in | ...: [deg | null, ..]}}}}
 *
 * It reads what it knows and leaves out what it does not: a joint, a side or
 * a direction this reader has no place for is dropped, and a reading whose
 * movement the map does not name has no value. Only version 1 is read —
 * another version may mean the same keys measured differently, so a clip
 * with one just keeps today's screen instead of guessing.
 */

import type { TripleJointKey } from '@/lib/anim/kinematics';
import type { AngleTableData } from './display';

/** Head to toe, the pipeline's own order. */
export const REACH_JOINT_ORDER = ['neck', 'shoulder', 'elbow', 'trunk', 'hip', 'knee', 'ankle'] as const;
export type ReachJoint = (typeof REACH_JOINT_ORDER)[number];

/** The neck and the trunk: one reading for the whole body, not a side each. */
export const isMidlineJoint = (joint: ReachJoint): boolean => joint === 'neck' || joint === 'trunk';
export const LIMB_JOINTS: ReachJoint[] = REACH_JOINT_ORDER.filter((j) => !isMidlineJoint(j));
export const MIDLINE_JOINTS: ReachJoint[] = REACH_JOINT_ORDER.filter(isMidlineJoint);

/** The joint that has to be bent 30°+ for this one's rotation to read, as a physio tests it. */
export function bentForRotation(joint: ReachJoint): ReachJoint | null {
  return joint === 'hip' ? 'knee' : joint === 'shoulder' ? 'elbow' : null;
}

export type ReachSide = 'left' | 'right' | 'body';

/** Where a movement sits on its joint's map: up/down/out/inward are the map's four directions; the turns are the bar under it. */
export type ReachWay = 'up' | 'down' | 'out' | 'inward' | 'turnIn' | 'turnOut';

/** movements.json's own direction keys, to ReachWay. */
const WAY_JSON: Record<string, ReachWay> = {
  up: 'up',
  down: 'down',
  out: 'out',
  in: 'inward',
  turn_in: 'turnIn',
  turn_out: 'turnOut',
};

/** A movement's clinical name, and a typical adult's range of it, degrees. */
export interface ReachMovement {
  name: string;
  typical: number;
}

/** What one side read on one row: how far, and which movement it was in. A
 *  null `way` with `degrees` is near the joint's zero — "Neutral". */
export interface ReachReading {
  degrees: number | null;
  way: ReachWay | null;
}

/** One side of one joint across the recording. */
export interface ReachSideData {
  /** The furthest it went each way; null where not measured. Below 0 for a
   *  knee/elbow that never came straight: how far short, "lacks 20°". */
  reached: Partial<Record<ReachWay, number | null>>;
  /** The one reading its card prints, a row each. */
  live: ReachReading[];
  /** Degrees a row, towards up/out/turnIn, below 0 the opposite way — places the map's dots. */
  tracks: Partial<Record<ReachWay, (number | null)[]>>;
}

/** One joint's map: the movements it has, and how far each side went. */
export interface ReachMap {
  joint: ReachJoint;
  movements: Partial<Record<ReachWay, ReachMovement>>;
  /** Left before right, or `body` alone. Never empty. */
  sides: Partial<Record<ReachSide, ReachSideData>>;
}

/** Whether the map has a rotation bar: both turns named. */
export const mapTurns = (map: ReachMap): boolean => !!(map.movements.turnIn && map.movements.turnOut);

/** Whether either side's rotation was actually read on this recording. */
export const mapTurnMeasured = (map: ReachMap): boolean =>
  Object.values(map.sides).some((s) => s && (s.reached.turnIn != null || s.reached.turnOut != null));

export interface ClipMovements {
  version: 1;
  /** Source-video frame numbers, one per row. */
  frameIdxs: number[];
  /** The joint that moved most first. Never empty. */
  maps: ReachMap[];
}

/** `maps[0]`, or null for a joint the file has no map of. */
export const mapOf = (movements: ClipMovements, joint: ReachJoint): ReachMap | null =>
  movements.maps.find((m) => m.joint === joint) ?? null;

/* ---------- decoding ---------- */

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const toInt = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);

function buildSide(raw: Record<string, unknown>, movements: ReachMap['movements']): ReachSideData {
  const reached: ReachSideData['reached'] = {};
  if (isObj(raw.reached)) {
    for (const [key, way] of Object.entries(WAY_JSON)) {
      if (key in raw.reached) reached[way] = toInt((raw.reached as Record<string, unknown>)[key]);
    }
  }

  const liveRaw = isObj(raw.live) ? raw.live : {};
  const degreesArr = Array.isArray(liveRaw.degrees) ? liveRaw.degrees : [];
  const wayArr = Array.isArray(liveRaw.way) ? liveRaw.way : [];
  const live: ReachReading[] = degreesArr.map((d, i): ReachReading => {
    const degrees = toInt(d);
    const word = i < wayArr.length ? wayArr[i] : null;
    if (word === null || word === undefined) return { degrees, way: null };
    const way = typeof word === 'string' ? WAY_JSON[word] : undefined;
    // A movement this map has no name for cannot be printed: no value,
    // rather than a "Neutral" the pipeline did not say.
    return way !== undefined && movements[way] ? { degrees, way } : { degrees: null, way: null };
  });

  const tracks: ReachSideData['tracks'] = {};
  if (isObj(raw.tracks)) {
    for (const [key, way] of Object.entries(WAY_JSON)) {
      const v = (raw.tracks as Record<string, unknown>)[key];
      if (Array.isArray(v)) tracks[way] = v.map(toInt);
    }
  }

  return { reached, live, tracks };
}

function buildMap(raw: unknown): ReachMap | null {
  if (!isObj(raw)) return null;
  const joint =
    typeof raw.joint === 'string' && (REACH_JOINT_ORDER as readonly string[]).includes(raw.joint)
      ? (raw.joint as ReachJoint)
      : null;
  if (!joint) return null;

  const movements: ReachMap['movements'] = {};
  if (isObj(raw.movements)) {
    for (const [key, way] of Object.entries(WAY_JSON)) {
      const v = (raw.movements as Record<string, unknown>)[key];
      if (isObj(v) && typeof v.name === 'string') {
        movements[way] = { name: v.name, typical: typeof v.typical === 'number' && Number.isFinite(v.typical) ? v.typical : 0 };
      }
    }
  }

  const allowed: ReachSide[] = isMidlineJoint(joint) ? ['body'] : ['left', 'right'];
  const sides: ReachMap['sides'] = {};
  if (isObj(raw.sides)) {
    for (const side of allowed) {
      const s = (raw.sides as Record<string, unknown>)[side];
      if (isObj(s)) sides[side] = buildSide(s, movements);
    }
  }

  if (!Object.keys(movements).length || !Object.keys(sides).length) return null;
  return { joint, movements, sides };
}

/** Reads version 1 of movements.json; any other version, or a shape it can't parse, is `null`. */
export function buildMovements(raw: unknown): ClipMovements | null {
  if (!isObj(raw) || raw.version !== 1) return null;
  const frameIdxs = (Array.isArray(raw.frame_idxs) ? raw.frame_idxs : []).map(toInt).filter((v): v is number => v !== null);

  // Kept in the file's order: the joint that moved most comes first.
  const seen = new Set<ReachJoint>();
  const maps: ReachMap[] = [];
  for (const m of Array.isArray(raw.maps) ? raw.maps : []) {
    const built = buildMap(m);
    if (built && !seen.has(built.joint)) {
      seen.add(built.joint);
      maps.push(built);
    }
  }

  if (!frameIdxs.length || !maps.length) return null;
  return { version: 1, frameIdxs, maps };
}

/* ---------- loading (browser) ---------- */

export const movementsUrl = (animPath: string) => `/api/sessions/movements?path=${encodeURIComponent(animPath)}`;

const cache = new Map<string, Promise<ClipMovements | null>>();

/** A clip's reach maps, or null when the pipeline wrote none (or an unreadable one). */
export function loadClipMovements(animPath: string): Promise<ClipMovements | null> {
  const cached = cache.get(animPath);
  if (cached) return cached;

  const task = (async (): Promise<ClipMovements | null> => {
    try {
      const res = await fetch(movementsUrl(animPath));
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return buildMovements(await res.json());
    } catch (err) {
      console.warn(`[sessions] reach maps for ${animPath} failed to load`, err);
      return null;
    }
  })();

  cache.set(animPath, task);
  return task;
}

/* ---------- presentation helpers (goniometer.dart) ---------- */

/** What a side's card says on `row`: the degrees (null for no value) and the movement under them. */
export function readout(map: ReachMap, side: ReachSide, row: number): { degrees: number | null; movement: string } {
  const reading = row >= 0 ? map.sides[side]?.live[row] : undefined;
  if (!reading || reading.degrees == null) return { degrees: null, movement: '' };
  const way = reading.way;
  return { degrees: reading.degrees, movement: way === null ? 'Neutral' : (map.movements[way]?.name ?? '') };
}

/** How far a side went one way, as the map prints it: "lacks 20°" for a joint that stayed short of straight. */
export function reachedLabel(degrees: number | null | undefined): string {
  if (degrees == null) return '–';
  if (degrees < 0) return `lacks ${-degrees}°`;
  return `${degrees}°`;
}

/**
 * Each stage frame's row among `frameIdxs` (source-video numbers): the row
 * of the same frame, else the nearest within half the file's own step, and
 * null farther off than that (goniometer.dart `rowsOn`/`rowOf`).
 */
export function rowForFrame(frameIdxs: number[], frame: number): number | null {
  if (!frameIdxs.length) return null;
  const order = frameIdxs.map((_, i) => i).sort((a, b) => frameIdxs[a] - frameIdxs[b]);
  const sorted = order.map((i) => frameIdxs[i]);
  const steps: number[] = [];
  for (let i = 1; i < sorted.length; i++) if (sorted[i] > sorted[i - 1]) steps.push(sorted[i] - sorted[i - 1]);
  steps.sort((a, b) => a - b);
  const reach = steps.length ? Math.floor((steps[Math.floor(steps.length / 2)] + 1) / 2) : 0;

  let lo = 0;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < frame) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && frame - sorted[lo - 1] < sorted[lo] - frame) lo--;
  return Math.abs(sorted[lo] - frame) <= reach ? order[lo] : null;
}

/**
 * What a side's card says on stage `frame`, blended between the two recorded
 * rows it falls between - so the number tracks the figure's own continuous
 * motion frame by frame instead of holding a stale reading until the next
 * sampled row arrives and then jumping to it (visibly out of sync with a
 * body that is clearly still moving between rows, worst with a sparse file).
 * `rowForFrame`/`readout` still pick the exact row's own reading when the
 * pipeline recorded one for this very frame; the movement word (Flexion,
 * Neutral, ...) has no fraction to blend, so it is read off whichever row
 * `frame` sits closer to.
 */
export function liveReadout(
  movements: ClipMovements,
  map: ReachMap,
  side: ReachSide,
  frame: number
): { degrees: number | null; movement: string } {
  const { frameIdxs } = movements;
  if (!frameIdxs.length) return { degrees: null, movement: '' };
  const order = frameIdxs.map((_, i) => i).sort((a, b) => frameIdxs[a] - frameIdxs[b]);
  const sorted = order.map((i) => frameIdxs[i]);

  const steps: number[] = [];
  for (let i = 1; i < sorted.length; i++) if (sorted[i] > sorted[i - 1]) steps.push(sorted[i] - sorted[i - 1]);
  steps.sort((a, b) => a - b);
  const reach = steps.length ? Math.floor((steps[Math.floor(steps.length / 2)] + 1) / 2) : 0;

  // First row at or past `frame`.
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < frame) lo = mid + 1;
    else hi = mid;
  }

  if (sorted[lo] === frame || lo === 0 || sorted[lo] < frame) {
    // Exactly on a row, before the first one, or past the last one - nothing to blend.
    return Math.abs(sorted[lo] - frame) <= reach || sorted[lo] === frame ? readout(map, side, order[lo]) : { degrees: null, movement: '' };
  }

  const before = readout(map, side, order[lo - 1]);
  const after = readout(map, side, order[lo]);
  const t = (frame - sorted[lo - 1]) / (sorted[lo] - sorted[lo - 1]);
  const nearer = t <= 0.5 ? before : after;
  if (before.degrees == null || after.degrees == null) return nearer;
  return { degrees: Math.round(before.degrees + (after.degrees - before.degrees) * t), movement: nearer.movement };
}

/**
 * The angle table (display.ts's `AngleTableData` shape) read straight off
 * movements.json instead of display.npz - the same numbers the floating
 * joint cards print (JointCards/`readout`), so the panel's table and the
 * cards on the figure never disagree. One row per limb joint the file maps,
 * shoulder/elbow/hip/knee/ankle order, left vs right, a value per stage
 * frame via `rowForFrame`.
 */
export function angleTableFromMovements(movements: ClipMovements, frameCount: number): AngleTableData {
  const idx = Array.from({ length: frameCount }, (_, i) => i);
  const valueOf = (map: ReachMap, side: ReachSide, frame: number): number | null =>
    liveReadout(movements, map, side, frame).degrees;

  const rows = LIMB_JOINTS.filter((joint) => movements.maps.some((m) => m.joint === joint)).map((joint) => {
    const map = movements.maps.find((m) => m.joint === joint)!;
    return {
      joint,
      left: idx.map((f) => (map.sides.left ? valueOf(map, 'left', f) : null)),
      right: idx.map((f) => (map.sides.right ? valueOf(map, 'right', f) : null)),
      decimals: 0,
    };
  });

  return { rows, sides: idx.map(() => null) };
}

/** The joint whose map is open below the body (the Flutter app tracks only the joint, not a side — both side's cards highlight together). */
export interface OpenReachJoint {
  joint: ReachJoint;
  /** Which side's arc shows on the 3D figure; `body` draws no arc (the neck/trunk never do). */
  side: ReachSide;
}

/**
 * The map open when the replay starts: the joint that moved most, `maps[0]`
 * — the first limb joint instead when that's the neck or the trunk, since
 * neither has a card of its own to show open.
 */
export function defaultOpenReachJoint(movements: ClipMovements): OpenReachJoint {
  const map = isMidlineJoint(movements.maps[0].joint)
    ? (movements.maps.find((m) => !isMidlineJoint(m.joint)) ?? movements.maps[0])
    : movements.maps[0];
  const side: ReachSide = map.sides.left ? 'left' : map.sides.right ? 'right' : 'body';
  return { joint: map.joint, side };
}

/** The reach joint+side's rig key for the figure's arc, or null — the neck and the trunk draw no arc on the body. */
export function tripleJointKeyOf(joint: ReachJoint, side: ReachSide): TripleJointKey | null {
  if (side === 'body' || isMidlineJoint(joint)) return null;
  return `${joint}${side === 'left' ? 'L' : 'R'}` as TripleJointKey;
}
