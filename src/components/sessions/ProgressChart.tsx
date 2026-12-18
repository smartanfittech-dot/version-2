'use client';

/**
 * The Progress line: the patient app's chart (knee_progress_screen.dart),
 * same insets, axis, colours and click rules. Each step is coloured by what
 * it did: up past the steady band, down past it, or holding.
 */

import { useEffect, useRef, useState } from 'react';
import { axisStepOf, formatMetric, steadyOf, type Metric, type ProgressPoint } from '@/lib/sessions/progress';

export const TREND = { up: '#A4F06B', steady: '#FFB454', down: '#FF8A80', start: '#86DCCB' } as const;
const INK = '#F4FFF8';
const GRID = '#2B5E56';
const CARD = '#0B3F39';
const HEIGHT = 190;
const PAD = { left: 34, right: 18, top: 34, bottom: 26 };
/** Below this much room per point, the chart scrolls sideways. */
const MIN_GAP = 34;

function axisOf(metric: Metric, values: number[]) {
  const step = axisStepOf(metric);
  const min = Math.min(...values);
  const max = Math.max(...values);
  let lo = Math.floor((min - 0.8 * step) / step) * step;
  let hi = Math.ceil((max + 0.8 * step) / step) * step;
  if (hi - lo < 3 * step) {
    const grow = (3 * step - (hi - lo)) / 2;
    lo -= Math.ceil(grow / step) * step;
    hi += Math.floor(grow / step) * step;
    if (hi - lo < 3 * step) hi = lo + 3 * step;
  }
  if (lo < 0 && min >= 0) [lo, hi] = [0, hi - lo];
  // The middle gridline is labelled, so it must land on a whole number.
  if ((lo + hi) % 2 !== 0) hi += step;
  return { lo, hi, step };
}

const trendOf = (metric: Metric, d: number) =>
  d > steadyOf(metric) ? TREND.up : d < -steadyOf(metric) ? TREND.down : TREND.steady;

/** d3's curveBumpX between two points. */
const bump = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const mx = (a.x + b.x) / 2;
  return `M${a.x},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`;
};

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export default function ProgressChart({
  metric,
  points,
  chosen,
  day0,
  onPick,
}: {
  metric: Metric;
  points: ProgressPoint[];
  chosen: ProgressPoint;
  day0: ProgressPoint | null;
  onPick: (p: ProgressPoint) => void;
}) {
  const [hostRef, hostWidth] = useWidth();
  const width = Math.max(hostWidth, PAD.left + PAD.right + (points.length - 1) * MIN_GAP);
  const values = points.map((p) => p.value);
  const { lo, hi, step } = axisOf(metric, values);
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const at = points.map((p, i) => ({
    p,
    x: points.length === 1 ? PAD.left + plotW / 2 : PAD.left + (i * plotW) / (points.length - 1),
    y: y(p.value),
  }));
  const best = at.reduce((b, a) => (a.p.value >= b.p.value ? a : b));
  const gap = at.length > 1 ? at[1].x - at[0].x : Infinity;
  const scrollRef = useRef<HTMLDivElement>(null);
  // Start at the newest end.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [width]);

  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const cx = ((e.clientX - box.left) / box.width) * width;
    const hit = Math.min(16, 0.3 * gap);
    const near = at.reduce((n, a) => (Math.abs(a.x - cx) < Math.abs(n.x - cx) ? a : n));
    // Off a dot, the step clicked on answers for the point it leads to.
    const target = Math.abs(near.x - cx) <= hit ? near : (at.find((a) => a.x > cx) ?? at.at(-1)!);
    onPick(target.p);
  };

  return (
    <div className="m-prog-chart" ref={hostRef}>
      <div className="m-prog-scroll" ref={scrollRef}>
        <svg width={width} height={HEIGHT} onClick={click} role="img" aria-label={`${metric.name} over time`}>
          <defs>
            {Object.entries(TREND).map(([k, c]) => (
              <linearGradient key={k} id={`m-prog-fill-${k}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={c} stopOpacity="1" />
                <stop offset="1" stopColor={c} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          <Grid lo={lo} hi={hi} y={y} width={width} metric={metric} />
          {day0 && points.length > 1 && <Baseline value={day0.value} y={y(day0.value)} lo={lo} hi={hi} width={width} metric={metric} />}
          {at.slice(1).map((b, i) => {
            const a = at[i];
            const colour = trendOf(metric, b.p.value - a.p.value);
            const key = Object.entries(TREND).find(([, c]) => c === colour)![0];
            const into = b.p === chosen;
            const base = PAD.top + plotH;
            return (
              <g key={b.p.id} className="m-prog-seg" style={{ animationDelay: `${(i * 900) / at.length}ms` }}>
                <path
                  d={`${bump(a, b)} L${b.x},${base} L${a.x},${base} Z`}
                  fill={`url(#m-prog-fill-${key})`}
                  opacity={into ? 0.3 : 0.15}
                />
                {into && <path d={bump(a, b)} stroke={colour} strokeWidth={10} strokeOpacity={0.28} fill="none" strokeLinecap="round" />}
                <path d={bump(a, b)} stroke={colour} strokeWidth={2.8} fill="none" strokeLinecap="round" />
              </g>
            );
          })}
          {at.map((a, i) => (
            <Dot key={a.p.id} a={a} prev={at[i - 1]} metric={metric} chosen={a.p === chosen} best={a === best && points.length > 1} width={width} />
          ))}
          {at.map((a, i) =>
            i === 0 || i === at.length - 1 || a === best || gap >= 44 ? (
              <text key={a.p.id} x={a.x} y={HEIGHT - 6} textAnchor="middle" className="m-prog-x">
                {a.p.label}
              </text>
            ) : null
          )}
        </svg>
      </div>
    </div>
  );
}

function Grid({ lo, hi, y, width, metric }: { lo: number; hi: number; y: (v: number) => number; width: number; metric: Metric }) {
  return (
    <g>
      {[lo, (lo + hi) / 2, hi].map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
          <text x={PAD.left - 6} y={y(v) + 3.5} textAnchor="end" className="m-prog-y">
            {formatMetric(metric, Math.round(v))}
          </text>
        </g>
      ))}
    </g>
  );
}

function Baseline({ value, y, lo, hi, width, metric }: { value: number; y: number; lo: number; hi: number; width: number; metric: Metric }) {
  // In a week's view Day 0 can sit outside the range: then it is not drawn.
  if (value < lo || value > hi) return null;
  const below = y + 16 < HEIGHT - PAD.bottom;
  return (
    <g>
      <line x1={PAD.left} x2={width - PAD.right} y1={y} y2={y} stroke={INK} strokeOpacity={0.6} strokeWidth={1.3} strokeDasharray="4 4" />
      <text x={width - PAD.right} y={below ? y + 14 : y - 6} textAnchor="end" className="m-prog-base">
        Day 0, {formatMetric(metric, value)}
      </text>
    </g>
  );
}

function Dot({
  a,
  prev,
  metric,
  chosen,
  best,
  width,
}: {
  a: { p: ProgressPoint; x: number; y: number };
  prev?: { p: ProgressPoint };
  metric: Metric;
  chosen: boolean;
  best: boolean;
  width: number;
}) {
  const ring = prev ? trendOf(metric, a.p.value - prev.p.value) : TREND.start;
  const label = `Best ${formatMetric(metric, a.p.value)}`;
  const w = label.length * 6.4 + 14;
  // The pill stays inside the chart at either end.
  const px = Math.min(Math.max(a.x - w / 2, 2), width - w - 2);
  const py = Math.max(a.y - 36, 2);
  return (
    <g style={{ cursor: 'pointer' }}>
      {chosen && <circle cx={a.x} cy={a.y} r={9} fill="none" stroke={INK} strokeWidth={1.6} />}
      {best ? (
        <>
          <circle cx={a.x} cy={a.y} r={12} fill={TREND.up} fillOpacity={0.28} />
          <circle cx={a.x} cy={a.y} r={6.5} fill={TREND.up} stroke={CARD} strokeWidth={2} />
          <g transform={`translate(${px},${py})`}>
            <rect width={w} height={20} rx={10} fill={TREND.up} />
            <text x={w / 2} y={14} textAnchor="middle" className="m-prog-best">
              {label}
            </text>
          </g>
        </>
      ) : (
        <circle cx={a.x} cy={a.y} r={4.2} fill={a.p.id === 'day0' ? INK : CARD} stroke={ring} strokeWidth={2} />
      )}
      {/* An easier target than the dot. */}
      <circle cx={a.x} cy={a.y} r={14} fill="transparent" />
    </g>
  );
}

