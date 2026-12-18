/**
 * Reach map geometry — pure drawing math for ReachMapCard, ported from the
 * patient app's own painter (presentation/goniometer/reach_painters.dart),
 * kept apart from the JSX the way AnalysisPanel.tsx keeps its own chart math
 * separate from its components.
 *
 * The map's own axes: forward is up, backward is down, outward is right,
 * inward is left. Drawn in a square viewBox centred on the joint (the centre
 * itself can shift off (0,0) when one direction reaches much further than
 * its opposite, exactly as the app's canvas does), scaled so the typical
 * adult's range and every reached value both fit with a margin.
 */

import type { ReachMap, ReachSide, ReachSideData, ReachWay } from '@/lib/sessions/movements';

export const VIEW = 100; // viewBox is -VIEW..VIEW on both axes

/** The patient's left in mint, filled; their right in amber, outlined. The
 *  neck and the trunk, which have no side, take the current text colour. */
export const REACH_SIDE_COLOR: Record<ReachSide, string> = {
  left: '#2FE3B0',
  right: '#FFC46B',
  body: 'currentColor',
};

const SHAPE_WAYS: ReachWay[] = ['up', 'out', 'down', 'inward'];

export interface MapLayout {
  /** Degrees-per-viewBox-unit. */
  scale: number;
  centre: { x: number; y: number };
}

/** The widest value, typical or reached, for one of the map's four directions. */
function widest(map: ReachMap, way: ReachWay): number {
  const values = [
    map.movements[way]?.typical ?? 0,
    ...Object.values(map.sides).map((s) => s?.reached[way] ?? 0),
  ];
  return Math.max(0, ...values);
}

/** The map's scale and centre, or null when it has nothing to draw (no up/down range at all). */
export function layoutOf(map: ReachMap): MapLayout | null {
  const [up, out, down, inward] = SHAPE_WAYS.map((w) => widest(map, w));
  if (up + down <= 0) return null;
  // A joint that only bends is drawn this wide, so it still has a shape.
  const slim = (up + down) * 0.12;
  const right = Math.max(out, slim);
  const left = Math.max(inward, slim);
  const size = VIEW * 2 - 16;
  const scale = Math.min(size / (left + right), size / (up + down));
  return { scale, centre: { x: ((left - right) * scale) / 2, y: ((up - down) * scale) / 2 } };
}

function ext(map: ReachMap, way: ReachWay, degrees: number | null | undefined, slim: number): number {
  const named = !!map.movements[way];
  return Math.max(named ? 0 : slim, degrees ?? 0);
}

/**
 * One reach's outline: the four directions' extents as quarter-ellipse arcs
 * through the top/right/bottom/left points, matching ReachPainter.paint's
 * `shape()` exactly (a rounded kite, not a plain diamond).
 */
export function shapePath(map: ReachMap, layout: MapLayout, reach: (way: ReachWay) => number | null | undefined): string {
  const [up, down] = [widest(map, 'up'), widest(map, 'down')];
  const slim = (up + down) * 0.12;
  const [u, o, d, i] = SHAPE_WAYS.map((w) => ext(map, w, reach(w), slim) * layout.scale);
  const { x: cx, y: cy } = layout.centre;
  const top = `${cx},${(cy - u).toFixed(1)}`;
  const right = `${(cx + o).toFixed(1)},${cy}`;
  const bottom = `${cx},${(cy + d).toFixed(1)}`;
  const left = `${(cx - i).toFixed(1)},${cy}`;
  return (
    `M${top} ` +
    `A${o.toFixed(1)},${u.toFixed(1)} 0 0,1 ${right} ` +
    `A${o.toFixed(1)},${d.toFixed(1)} 0 0,1 ${bottom} ` +
    `A${i.toFixed(1)},${d.toFixed(1)} 0 0,1 ${left} ` +
    `A${i.toFixed(1)},${u.toFixed(1)} 0 0,1 ${top} Z`
  );
}

/** The dashed "typical adult's range" outline. */
export const typicalShapePath = (map: ReachMap, layout: MapLayout): string =>
  shapePath(map, layout, (w) => map.movements[w]?.typical);

/** One side's own reach outline. */
export const sideShapePath = (map: ReachMap, layout: MapLayout, side: ReachSideData): string =>
  shapePath(map, layout, (w) => side.reached[w]);

/** One side's dot on the frame on screen, or null where it has no up/out position there. */
export function dotAt(side: ReachSideData, row: number, layout: MapLayout): { x: number; y: number } | null {
  const y = row >= 0 ? side.tracks.up?.[row] : undefined;
  if (y == null) return null;
  const x = (row >= 0 ? side.tracks.out?.[row] : undefined) ?? 0;
  return { x: layout.centre.x + x * layout.scale, y: layout.centre.y - y * layout.scale };
}

/* ---------- rotation bar (TurnPainter) ---------- */

export const TURN_BAR_WIDTH = 200;

/** `degrees` (inward positive) to an x position on a 0..TURN_BAR_WIDTH bar spanning inwards..outwards. */
export function turnX(inwards: number, outwards: number, degrees: number): number {
  const span = inwards + outwards;
  if (span <= 0) return TURN_BAR_WIDTH / 2;
  return Math.max(0, Math.min(1, (inwards - degrees) / span)) * TURN_BAR_WIDTH;
}
