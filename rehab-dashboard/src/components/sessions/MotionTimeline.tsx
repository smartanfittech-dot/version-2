/**
 * Transport track
 *
 * One lane per protocol tier, filled at every frame that tier's checks failed,
 * so the shape of the faults is visible without scrubbing: a red band across
 * one rep reads differently from red across the whole clip.
 *
 * Clips with no per-frame checks — the MHR body, and takes modelled before the
 * analysis pass existed — have no tiers to stack, so the track shows both knee
 * angles instead of three empty lanes.
 *
 * A reading card being looked at shades its frames: darker over those its
 * number was measured on, lighter over those it plays.
 *
 * Drawn on a canvas rather than in SVG: a long clip is thousands of frames, and
 * the fills are solid rectangles with no interaction of their own. The playhead
 * stays a DOM node so it moves without a repaint.
 */

'use client';

import React, { useCallback, useEffect, useRef } from 'react';
import type { AngleSeries } from '@/lib/anim/kinematics';
import { TIERS, TIER_META, runsOf, type Lanes } from './laneData';

const HEIGHT = 44;
const LANE_H = 10;
const LANE_GAP = 3;
const TOP = 5;
const PAD = 4;

/** Rounded rectangle path, since the field and each lane carry a radius. */
function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export default function MotionTimeline({
  lanes,
  angles,
  frameCount,
  currentFrame,
  theme,
  onSeek,
  span = null,
}: {
  lanes: Lanes;
  angles: AngleSeries | null;
  frameCount: number;
  currentFrame: number;
  /** Passed so a theme change redraws the canvas against the new tokens. */
  theme: 'light' | 'dark';
  onSeek: (frame: number) => void;
  /** The selected card's frames: measured over (`start`-`end`) and played (`playStart`-`playEnd`), inclusive. */
  span?: { start: number; end: number; playStart: number; playEnd: number } | null;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragging = useRef(false);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const w = wrap.clientWidth;
    if (!w) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = HEIGHT * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${HEIGHT}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, HEIGHT);

    const style = getComputedStyle(wrap);
    const col = (name: string) => style.getPropertyValue(name).trim();

    // The field the lanes sit in.
    ctx.fillStyle = col('--surface-2');
    round(ctx, 0, 0, w, HEIGHT, 7);
    ctx.fill();
    ctx.strokeStyle = col('--border');
    ctx.lineWidth = 1;
    round(ctx, 0.5, 0.5, w - 1, HEIGHT - 1, 7);
    ctx.stroke();

    const inner = w - PAD * 2;

    /** The selected card's frames, over everything else. */
    const shade = () => {
      if (!span || frameCount < 1) return;
      const x = (f: number) => PAD + (f / frameCount) * inner;
      ctx.fillStyle = col('--brand');
      for (const [a, b, alpha] of [
        [span.playStart, span.playEnd, 0.14],
        [span.start, span.end, 0.32],
      ] as const) {
        ctx.globalAlpha = alpha;
        ctx.fillRect(x(a), 0, Math.max(x(b + 1) - x(a), 2), HEIGHT);
      }
      ctx.globalAlpha = 1;
    };

    // No tiers to stack: show both knee angles instead of three empty lanes.
    if (!lanes.hasData) {
      const traces: [keyof AngleSeries, string][] = [
        ['kneeL', col('--brand')],
        ['kneeR', col('--note')],
      ];
      for (const [key, stroke] of traces) {
        const series = angles?.[key];
        if (!series || series.length < 2) continue;
        ctx.beginPath();
        series.forEach((raw, i) => {
          const v = Math.max(0, Math.min(180, raw));
          const x = PAD + (i / (series.length - 1)) * inner;
          const y = HEIGHT - 5 - (v / 180) * (HEIGHT - 10);
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      shade();
      return;
    }

    const n = lanes.frameCount;
    if (!n) return;

    TIERS.forEach((tier, i) => {
      const y = TOP + i * (LANE_H + LANE_GAP);

      ctx.fillStyle = col('--surface-3');
      round(ctx, PAD, y, inner, LANE_H, 3);
      ctx.fill();

      ctx.fillStyle = col(TIER_META[tier].token);
      for (const [start, end] of runsOf(lanes.lanes[tier])) {
        const x = PAD + (start / n) * inner;
        // At least a hairline, so a single-frame fault stays visible.
        const width = Math.max(((end - start) / n) * inner, 1);
        ctx.fillRect(x, y, width, LANE_H);
      }
    });
    shade();
    // `theme` is not read here: the colours come from CSS custom properties
    // resolved at draw time, so a theme change must force a redraw even though
    // the linter cannot see it being used.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lanes, angles, theme, span, frameCount]);

  useEffect(() => {
    draw();
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => draw());
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [draw]);

  const seekTo = useCallback(
    (clientX: number) => {
      const wrap = wrapRef.current;
      if (!wrap || frameCount < 1) return;
      const rect = wrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onSeek(Math.round(ratio * (frameCount - 1)));
    },
    [frameCount, onSeek]
  );

  const max = Math.max(1, frameCount - 1);
  const left = `${(Math.min(currentFrame, max) / max) * 100}%`;

  return (
    <div
      ref={wrapRef}
      className="m-tl-wrap"
      role="slider"
      tabIndex={0}
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(currentFrame, max)}
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        seekTo(e.clientX);
      }}
      onPointerMove={(e) => {
        if (dragging.current) seekTo(e.clientX);
      }}
      onPointerUp={(e) => {
        dragging.current = false;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentFrame - 1));
        if (e.key === 'ArrowRight') onSeek(Math.min(max, currentFrame + 1));
      }}
    >
      <canvas ref={canvasRef} />
      <div className="m-playhead" style={{ left }} />
    </div>
  );
}
