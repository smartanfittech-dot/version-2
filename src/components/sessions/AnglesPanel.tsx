/**
 * Angles
 *
 * The top of the replay's panel: a mirrored rail per joint, the left leg's
 * reading on the left and the right leg's on the right, each in its clinical
 * movement name ("Flexion 94°", or "Neutral"). Under each, a bar out from the
 * centre: the band is the range that side covered over its take, the dot is
 * now.
 *
 * Every number is display.npz's figure track, the corrected angle the phone
 * prints on the body and the cards read (lib/sessions/angles.ts); only the
 * movement's name is added here.
 */

'use client';

import React, { useMemo } from 'react';
import { jointName, type ClipDisplay } from '@/lib/sessions/display';
import { angleRails, railScale, readingAt, type AngleRail, type RailCell } from '@/lib/sessions/angles';

type Limb = 'left' | 'right';
type Picked = { joint: string; side: Limb };

const UPPER = new Set(['shoulder', 'elbow']);
const LOWER = new Set(['hip', 'knee', 'ankle']);

const pct = (deg: number, scale: number) => `${(Math.max(0, Math.min(deg, scale)) / scale) * 100}%`;

/** "leg", "arm", or "side" when the rails mix both. */
function limbWord(rails: AngleRail[]): string {
  const legs = rails.some((r) => LOWER.has(r.joint));
  const arms = rails.some((r) => UPPER.has(r.joint));
  return legs && arms ? 'side' : arms ? 'arm' : 'leg';
}

export default function AnglesPanel({
  left,
  right,
  leftRow,
  rightRow,
  active = [],
  onPick,
}: {
  /** The take the left column reads; a single replay passes its one take as both. */
  left: ClipDisplay | null;
  right: ClipDisplay | null;
  /** Each take's display.npz row showing now. */
  leftRow: number;
  rightRow: number;
  /** The joints pointed out on the figure: their readings light up. */
  active?: Picked[];
  /** Point a joint's side out on the figure; absent, the rails don't take clicks. */
  onPick?: (joint: string, side: Limb) => void;
}) {
  const rails = useMemo(() => angleRails(left, right), [left, right]);
  const word = limbWord(rails);

  return (
    <section className="m-angles" aria-label="Angles">
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-sr-body">Angles</h3>
        <span className="flex-1 h-px bg-gray-200" />
      </div>
      {!rails.length ? (
        <p className="m-angles-empty">This clip has no body angles: it was analysed before 10 Nov.</p>
      ) : (
        <div>
          <div className="m-angles-head">
            <span>
              <span className="m-side-mark m-side-mark-left">L</span>Left {word}
            </span>
            <span />
            <span className="m-angles-head-r">
              Right {word}
              <span className="m-side-mark m-side-mark-right">R</span>
            </span>
          </div>
          {rails.map((rail) => (
            <Rail key={rail.key} rail={rail} leftRow={leftRow} rightRow={rightRow} active={active} onPick={onPick} />
          ))}
        </div>
      )}
    </section>
  );
}

function Rail({
  rail,
  leftRow,
  rightRow,
  active,
  onPick,
}: {
  rail: AngleRail;
  leftRow: number;
  rightRow: number;
  active: Picked[];
  onPick?: (joint: string, side: Limb) => void;
}) {
  const scale = railScale(rail);
  const name = jointName(rail.joint);
  const half = (column: Limb, row: number) => {
    const cell = rail[column];
    const pick = onPick && cell ? () => onPick(rail.joint, column) : undefined;
    const on = active.some((a) => a.joint === rail.joint && a.side === column);
    return <Reading cell={cell} column={column} row={row} scale={scale} on={on} onPick={pick} label={name} />;
  };
  return (
    <div className="m-rail">
      {half('left', leftRow)}
      <span className="m-rail-joint">{name}</span>
      {half('right', rightRow)}
    </div>
  );
}

/** One side of a rail: its movement and degrees on `row`, over its bar. */
function Reading({
  cell,
  column,
  row,
  scale,
  on,
  onPick,
  label,
}: {
  cell: RailCell | null;
  column: Limb;
  row: number;
  scale: number;
  on: boolean;
  onPick?: () => void;
  label: string;
}) {
  const now = readingAt(cell, row);
  // Bars grow out from the centre: the left side's zero is on its right.
  const edge = column === 'left' ? 'right' : 'left';
  const body = (
    <>
      <span className="m-rail-text">
        {!now ? (
          <span className="m-rail-move">–</span>
        ) : now.movement === 'Neutral' ? (
          <span className="m-rail-move">Neutral</span>
        ) : (
          <>
            <span className="m-rail-move">{now.movement}</span>
            <b className="m-rail-deg">{now.degrees}°</b>
          </>
        )}
      </span>
      <span className="m-rail-track">
        {cell && (
          <i
            className="m-rail-band"
            style={{ [edge]: pct(cell.span.min, scale), width: pct(cell.span.max - cell.span.min, scale) }}
          />
        )}
        {now && <i className="m-rail-dot" style={{ [edge]: pct(now.degrees, scale) }} />}
      </span>
    </>
  );
  const className = `m-rail-side m-rail-${column}${on ? ' on' : ''}`;
  if (!onPick) return <span className={className}>{body}</span>;
  return (
    <button
      type="button"
      className={className}
      onClick={onPick}
      aria-pressed={on}
      title={`Point out the ${column} ${label.toLowerCase()} on the figure`}
    >
      {body}
    </button>
  );
}
