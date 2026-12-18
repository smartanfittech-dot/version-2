/**
 * Joint cards — the digital goniometer's left/right columns, floating
 * straight on the figure, one card per limb joint the recording measured.
 * The neck and the trunk have no card. Each card prints the joint's live
 * angle and the movement it is in on the frame being shown ("102°
 * Flexion"), reading straight off movements.json (lib/sessions/movements.ts)
 * — nothing is computed here beyond picking the row and formatting what it
 * says.
 *
 * Tapping a card opens that joint's reach map (ReachMapCard, in the panel).
 * Both of a joint's cards (left and right) highlight together, matching the
 * app: the map it opens shows both sides, not one.
 *
 * Ported from the patient app's own cards (presentation/goniometer/joint_cards.dart),
 * including its placement: a column either side of the body. The parent
 * must be `position: relative` for this absolute overlay to sit on the
 * figure rather than the page.
 */

'use client';

import React from 'react';
import { jointName } from '@/lib/sessions/display';
import {
  LIMB_JOINTS,
  liveReadout,
  type ClipMovements,
  type OpenReachJoint,
  type ReachJoint,
} from '@/lib/sessions/movements';

function JointCard({
  joint,
  side,
  movements,
  frame,
  open,
  onOpen,
}: {
  joint: ReachJoint;
  side: 'left' | 'right';
  movements: ClipMovements;
  frame: number;
  open: boolean;
  onOpen: () => void;
}) {
  const map = movements.maps.find((m) => m.joint === joint);
  if (!map || !map.sides[side]) return null;

  const { degrees, movement } = liveReadout(movements, map, side, frame);
  const name = `${side === 'left' ? 'Left' : 'Right'} ${jointName(joint)}`;
  const accent = side === 'left' ? '#2FE3B0' : '#FFC46B';
  const hasValue = degrees !== null;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-pressed={open}
      title={open ? `Showing ${name}’s map` : `Show ${name}’s reach map`}
      className="group block w-32 shrink-0 rounded-xl py-2.5 text-center shadow-[0_2px_8px_rgba(0,0,0,0.1),0_1px_2px_rgba(0,0,0,0.06)] transition-all hover:-translate-y-px hover:shadow-md"
      style={{
        background: open ? `${accent}14` : '#ffffff',
        boxShadow: open ? `0 0 0 2px ${accent}, 0 4px 12px rgba(0,0,0,0.12)` : undefined,
      }}
    >
      <span
        className="block truncate px-2 text-[11px] font-bold uppercase leading-tight tracking-wide"
        style={{ color: '#6b7280' }}
      >
        {jointName(joint)}
      </span>
      <span
        className="mt-1 block text-[24px] font-extrabold leading-tight tabular-nums"
        style={{ color: hasValue ? accent : '#C3C9D1' }}
      >
        {hasValue ? `${degrees}°` : '—'}
      </span>
      <span
        className="block min-h-3 truncate px-2 text-[11.5px] font-medium leading-snug"
        style={{ color: '#6b7280' }}
      >
        {movement}
      </span>
    </button>
  );
}

export default function JointCards({
  movements,
  frame,
  open,
  onOpen,
}: {
  movements: ClipMovements;
  /** The replay's current stage frame (source-video frame numbering). */
  frame: number;
  open: OpenReachJoint | null;
  onOpen: (joint: OpenReachJoint) => void;
}) {
  const limbs = LIMB_JOINTS.filter((j) => movements.maps.some((m) => m.joint === j));
  if (!limbs.length) return null;

  // Clears the HUD's top corners (the rep pill and the angle-eye toggle,
  // which stay up while the cards show) rather than centering across the
  // full stage height and running under them. The frame counter that
  // otherwise sits bottom-left is hidden while these cards show (see
  // MotionReplayModal's m-hud-bl), so the bottom is free for the ankle
  // cards. The HUD itself renders after this in the DOM (no z-index on
  // either), so even a sliver of overlap still leaves the rep pill and the
  // eye toggle on top.
  //
  // Capped to that band with its own scroll rather than centered across the
  // full height: a short stage with all five joints would otherwise spill
  // past the canvas into the transport bar below it, which is a different
  // box entirely.
  const column = (side: 'left' | 'right') => (
    <div
      className={`pointer-events-none absolute flex flex-col justify-start gap-1.5 overflow-y-auto ${side === 'left' ? 'left-2' : 'right-2'}`}
      style={{ top: 84, bottom: 20, scrollbarWidth: 'thin' }}
    >
      {limbs.map((joint) => (
        <div key={joint} className="pointer-events-auto">
          <JointCard
            joint={joint}
            side={side}
            movements={movements}
            frame={frame}
            open={open?.joint === joint}
            onOpen={() => onOpen({ joint, side })}
          />
        </div>
      ))}
    </div>
  );

  return (
    <div className="pointer-events-none absolute inset-0">
      {column('left')}
      {column('right')}
    </div>
  );
}
