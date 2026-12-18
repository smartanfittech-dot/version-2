/**
 * Reach map card — the open joint's 2D range-of-motion map: forward is up,
 * backward is down, outward is right, inward is left. The left side is
 * filled mint, the right outlined amber (the neck/trunk take the ink); the
 * dashed kite is a typical adult's range; a dot per side moves with the
 * replay. For a limb that turns, its rotation prints underneath.
 *
 * Ported from the patient app's own card (presentation/goniometer/reach_map_card.dart),
 * over ReachMap (lib/sessions/movements.ts) and the drawing math in
 * reachMapGeometry.ts — no measuring happens here.
 */

'use client';

import React from 'react';
import { jointName } from '@/lib/sessions/display';
import {
  bentForRotation,
  mapTurnMeasured,
  mapTurns,
  reachedLabel,
  rowForFrame,
  type ClipMovements,
  type ReachMap,
  type ReachWay,
} from '@/lib/sessions/movements';
import { dotAt, layoutOf, REACH_SIDE_COLOR, sideShapePath, turnX, typicalShapePath, TURN_BAR_WIDTH, VIEW } from './reachMapGeometry';

const SIDE_ORDER = ['left', 'right', 'body'] as const;

/** A movement's name over how far each side went; nothing for a movement the joint doesn't have. */
function Reached({ map, way, align = 'center' }: { map: ReachMap; way: ReachWay; align?: 'start' | 'center' | 'end' }) {
  const movement = map.movements[way];
  if (!movement) return null;
  const textAlign = align === 'start' ? 'left' : align === 'end' ? 'right' : 'center';
  const items = SIDE_ORDER.filter((s) => map.sides[s]);
  return (
    <div className={`flex flex-col ${align === 'start' ? 'items-start' : align === 'end' ? 'items-end' : 'items-center'}`}>
      <span className="text-[11px] text-sr-muted leading-tight" style={{ textAlign }}>
        {movement.name}
      </span>
      <span className="flex gap-2.5 mt-0.5">
        {items.map((side) => (
          <span key={side} className="text-[15px] font-semibold tabular-nums" style={{ color: REACH_SIDE_COLOR[side] }}>
            {reachedLabel(map.sides[side]?.reached[way])}
          </span>
        ))}
      </span>
    </div>
  );
}

function Legend({ sides }: { sides: ('left' | 'right' | 'body')[] }) {
  return (
    <div className="flex flex-col items-end gap-1 text-[11px] text-sr-muted">
      {sides
        .filter((s) => s !== 'body')
        .map((side) => (
          <span key={side} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: REACH_SIDE_COLOR[side] }} />
            {side === 'left' ? 'Left' : 'Right'}
          </span>
        ))}
      <span className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-gray-300" />
        Typical
      </span>
    </div>
  );
}

function ReachMapSvg({ map, row }: { map: ReachMap; row: number }) {
  const layout = layoutOf(map);
  if (!layout) return null;
  const sides = SIDE_ORDER.filter((s) => map.sides[s]);

  return (
    <svg viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`} className="w-full h-32" role="img" aria-label={`${jointName(map.joint)} reach map`}>
      <path d={typicalShapePath(map, layout)} fill="currentColor" className="text-gray-400/6" />
      <path d={typicalShapePath(map, layout)} fill="none" stroke="currentColor" className="text-gray-400" strokeWidth={1.2} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
      <line
        x1={layout.centre.x}
        y1={layout.centre.y - 90}
        x2={layout.centre.x}
        y2={layout.centre.y + 90}
        stroke="currentColor"
        className="text-gray-400/18"
        vectorEffect="non-scaling-stroke"
      />
      <line
        x1={layout.centre.x - 90}
        y1={layout.centre.y}
        x2={layout.centre.x + 90}
        y2={layout.centre.y}
        stroke="currentColor"
        className="text-gray-400/18"
        vectorEffect="non-scaling-stroke"
      />
      {sides.map((side) => {
        const data = map.sides[side];
        if (!data) return null;
        const d = sideShapePath(map, layout, data);
        const color = REACH_SIDE_COLOR[side];
        return (
          <path
            key={side}
            d={d}
            fill={side === 'right' ? 'none' : color}
            fillOpacity={side === 'right' ? undefined : 0.35}
            stroke={color}
            strokeWidth={2.4}
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
      {sides.map((side) => {
        const data = map.sides[side];
        const dot = data ? dotAt(data, row, layout) : null;
        if (!dot) return null;
        return (
          <g key={side}>
            <circle cx={dot.x} cy={dot.y} r={7} fill={REACH_SIDE_COLOR[side]} />
            <circle cx={dot.x} cy={dot.y} r={4} fill="currentColor" className="text-sr-ink" />
          </g>
        );
      })}
    </svg>
  );
}

/** One side's rotation bar: its furthest inward to outward turn, over a typical adult's range. */
function TurnBar({ map, side, row }: { map: ReachMap; side: 'left' | 'right' | 'body'; row: number }) {
  const data = map.sides[side];
  const inwards = map.movements.turnIn?.typical ?? 0;
  const outwards = map.movements.turnOut?.typical ?? 0;
  if (!data || inwards + outwards <= 0) return null;
  const color = REACH_SIDE_COLOR[side];
  const from = turnX(inwards, outwards, data.reached.turnIn ?? 0);
  const to = turnX(inwards, outwards, -(data.reached.turnOut ?? 0));
  const zero = turnX(inwards, outwards, 0);
  const now = row >= 0 ? data.tracks.turnIn?.[row] : undefined;

  return (
    <svg viewBox={`0 0 ${TURN_BAR_WIDTH} 10`} className="w-full h-2.5 mt-1.5" preserveAspectRatio="none">
      <rect x={0} y={2} width={TURN_BAR_WIDTH} height={6} rx={3} className="fill-sr-shelf" />
      <rect x={Math.min(from, to)} y={2} width={Math.abs(to - from)} height={6} rx={3} fill={color} />
      <rect x={zero - 0.5} y={0} width={1} height={10} fill="currentColor" className="text-sr-ink/50" />
      {now != null && <circle cx={turnX(inwards, outwards, now)} cy={5} r={3.5} fill="currentColor" className="text-sr-ink" />}
    </svg>
  );
}

function Turns({ map, row }: { map: ReachMap; row: number }) {
  const bent = bentForRotation(map.joint);
  const sides = SIDE_ORDER.filter((s) => map.sides[s]) as ('left' | 'right' | 'body')[];

  return (
    <div className="mt-3 pt-3 border-t border-sr-control">
      {!mapTurnMeasured(map) ? (
        <p className="text-[11px] text-sr-muted">
          {bent ? `Rotation shows when the ${jointName(bent).toLowerCase()} is bent.` : 'Rotation was not measured on this recording.'}
        </p>
      ) : (
        <>
          <div className="flex items-start justify-between">
            <Reached map={map} way="turnIn" align="start" />
            <Reached map={map} way="turnOut" align="end" />
          </div>
          {sides.map((side) => (
            <TurnBar key={side} map={map} side={side} row={row} />
          ))}
        </>
      )}
    </div>
  );
}

export default function ReachMapCard({ movements, map, frame }: { movements: ClipMovements; map: ReachMap; frame: number }) {
  const row = rowForFrame(movements.frameIdxs, frame) ?? -1;
  const sides = SIDE_ORDER.filter((s) => map.sides[s]) as ('left' | 'right' | 'body')[];

  return (
    <div className="rounded-lg border border-sr-control bg-sr-shelf/40 p-3">
      <div className="flex items-start gap-2">
        <span className="flex-1 text-base font-semibold text-sr-ink">{jointName(map.joint)}</span>
        <Reached map={map} way="up" />
        <div className="flex-1 flex justify-end">
          <Legend sides={sides} />
        </div>
      </div>

      <div className="flex items-center gap-1 mt-1.5">
        <div className="w-20 shrink-0">
          <Reached map={map} way="inward" align="start" />
        </div>
        <div className="flex-1">
          <ReachMapSvg map={map} row={row} />
        </div>
        <div className="w-20 shrink-0">
          <Reached map={map} way="out" align="end" />
        </div>
      </div>

      <div className="flex justify-center mt-1.5">
        <Reached map={map} way="down" />
      </div>

      {mapTurns(map) && <Turns map={map} row={row} />}
    </div>
  );
}
