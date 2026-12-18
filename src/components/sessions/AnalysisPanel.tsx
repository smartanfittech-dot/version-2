/**
 * Analysis panel — the pipeline's kinematics for one take.
 *
 * Every number here is read from the clip's own analysis in Storage
 * (lib/sessions/analysis.ts); nothing is re-derived in the browser, so the
 * portal and the patient app report the same thing: at a glance, check
 * points, reps and line of action.
 *
 * Charts are hand-rolled SVG: the data is already summarised — a couple of
 * dozen bins, a few hundred points — so a charting library would be weight
 * without a purpose.
 */

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Maximize2, Minimize2 } from '@/components/icons';
import {
  analysisReps,
  type AnalysisDwell,
  type AnalysisRange,
  type AnalysisRep,
  type ClipAnalysis,
} from '@/lib/sessions/analysis';
import {
  buildAngleTable,
  jointName,
  OTHER_LEG_COLOUR,
  WORK_LEG_COLOUR,
  type AngleTableData,
  type ClipDisplay,
} from '@/lib/sessions/display';
import { approxTargetFor } from '@/lib/reports/frames';
import { angleTableFromMovements, type ClipMovements, type OpenReachJoint } from '@/lib/sessions/movements';
import ReadingCards from './ReadingCards';
import ReachMapCard from './goniometer/ReachMapCard';

const ACCENT = '#0e7490';
const WARN = '#ea580c';
const BAD = '#dc2626';
const OK = '#059669';

type Pt = [number, number];

/** The verdict bands the reviewer sees beside the score. */
export function verdictOf(score: number): { label: string; tone: string } {
  if (score >= 90) return { label: 'Clean', tone: OK };
  if (score >= 80) return { label: 'Minor corrections', tone: WARN };
  if (score >= 60) return { label: 'Needs correction', tone: WARN };
  return { label: 'Significant faults', tone: BAD };
}

const fmt = (v: number | undefined | null, unit = '', dp = 1) =>
  v === undefined || v === null || !Number.isFinite(v) ? '—' : `${v.toFixed(dp)}${unit}`;

const degOrUnit = (unit: string) => (unit === 'deg' ? '°' : unit);

/** The panel shows the knee only; anything hip is left out. */
const isHip = (name: string) => /hip/i.test(name);

/* ---------- angle table (left leg vs right leg, straight from display.npz) ---------- */

const WORK_LEG = WORK_LEG_COLOUR; // the working leg's column (darker, for light cards)
const OTHER_LEG = OTHER_LEG_COLOUR; // the other leg's column

/** Which joint a click on the table should point at on the figure. */
export interface ActiveJoint {
  joint: string;
  side: 'left' | 'right';
}

/** One leg's live number and bar for a row - a button when it can point at the figure. */
function AngleCell({
  value,
  decimals,
  color,
  active,
  onClick,
}: {
  value: number | null;
  decimals: number;
  color: string;
  active: boolean;
  onClick?: () => void;
}) {
  const pct = value === null ? 0 : Math.max(0, Math.min(1, value / 180)) * 100;
  const content = (
    <>
      <span className="text-[17px] font-bold tabular-nums" style={{ color: value === null ? '#9ca3af' : color }}>
        {value === null ? '—' : `${value.toFixed(decimals)}°`}
      </span>
      <span className="relative h-0.75 w-14 rounded-full bg-sr-page overflow-hidden">
        <span
          className="absolute inset-y-0 right-0 rounded-full transition-[width] duration-150"
          style={{ width: `${pct}%`, backgroundColor: color, opacity: value === null ? 0 : 0.85 }}
        />
      </span>
    </>
  );
  if (!onClick) {
    return <span className="flex flex-1 flex-col items-end gap-1">{content}</span>;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={value === null}
      title={active ? 'Showing on the figure — click to let go' : 'Click to point this out on the figure'}
      className={`flex flex-1 flex-col items-end gap-1 rounded-md px-1.5 py-1 -mx-1.5 -my-1 transition-colors ${
        value === null
          ? 'cursor-default'
          : active
            ? 'bg-sr-primary-soft ring-1 ring-inset ring-sr-primary/40'
            : 'cursor-pointer hover:bg-sr-shelf'
      }`}
    >
      {content}
    </button>
  );
}

/** The table: joint, left leg, right leg, live with the replay frame on screen. Click a number to point it out on the figure. */
function AngleTable({
  table,
  frame,
  activeJoint = null,
  onJointClick,
}: {
  table: AngleTableData;
  frame: number;
  /** The joint a click here (or on the figure) currently points at. */
  activeJoint?: ActiveJoint | null;
  onJointClick?: (joint: string, side: 'left' | 'right') => void;
}) {
  const side = frame >= 0 && frame < table.sides.length ? table.sides[frame] : null;
  const leftColor = side === null ? '#374151' : side === 'left' ? WORK_LEG : OTHER_LEG;
  const rightColor = side === null ? '#374151' : side === 'right' ? WORK_LEG : OTHER_LEG;

  return (
    <div className="rounded-xl border border-sr-line overflow-hidden bg-white">
      <div className="flex items-center gap-2 bg-sr-shelf px-3.5 py-2 text-[10px] font-bold uppercase tracking-wide text-gray-400">
        <span className="flex-5">Joint</span>
        <span className="flex-4 flex items-center justify-end gap-1.5" style={{ color: leftColor }}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: leftColor }} />
          Left
        </span>
        <span className="flex-4 flex items-center justify-end gap-1.5" style={{ color: rightColor }}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: rightColor }} />
          Right
        </span>
      </div>
      {onJointClick && (
        <p className="px-3.5 py-1.5 text-[10px] text-gray-400 bg-sr-page/60 border-b border-sr-line">
          Tap a number to point out exactly where it&apos;s measured on the figure.
        </p>
      )}
      <div className="divide-y divide-gray-50">
        {table.rows.map((r) => {
          const left = frame >= 0 && frame < r.left.length ? r.left[frame] : null;
          const right = frame >= 0 && frame < r.right.length ? r.right[frame] : null;
          return (
            <div key={r.joint} className="flex items-center gap-2 px-3.5 py-2.5">
              <span className="flex-5 text-sm font-semibold text-sr-ink truncate">{jointName(r.joint)}</span>
              <span className="flex-4">
                <AngleCell
                  value={left}
                  decimals={r.decimals}
                  color={leftColor}
                  active={activeJoint?.joint === r.joint && activeJoint.side === 'left'}
                  onClick={onJointClick ? () => onJointClick(r.joint, 'left') : undefined}
                />
              </span>
              <span className="flex-4">
                <AngleCell
                  value={right}
                  decimals={r.decimals}
                  color={rightColor}
                  active={activeJoint?.joint === r.joint && activeJoint.side === 'right'}
                  onClick={onJointClick ? () => onJointClick(r.joint, 'right') : undefined}
                />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- chart primitives ---------- */

/** A filled area over evenly spaced values, drawn to a 0-100 box. */
function areaPath(values: number[], height = 100): string {
  const n = values.length;
  if (n < 2) return '';
  const max = Math.max(...values, 1e-6);
  const x = (i: number) => (i / (n - 1)) * 100;
  const y = (v: number) => height - (v / max) * height;
  const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  return `${line} L100,${height} L0,${height} Z`;
}

/** Points in their own units, scaled to fit a 0-100 box, y up. */
function fitPath(points: Pt[], bounds: { x0: number; x1: number; y0: number; y1: number }): string {
  if (points.length < 2) return '';
  const sx = 100 / (bounds.x1 - bounds.x0 || 1);
  const sy = 100 / (bounds.y1 - bounds.y0 || 1);
  return points
    .map(([px, py], i) => {
      const x = (px - bounds.x0) * sx;
      const y = 100 - (py - bounds.y0) * sy;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
}

function boundsOf(sets: Pt[][], pad = 0.06) {
  const all = sets.flat();
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const px = (x1 - x0) * pad || 1;
  const py = (y1 - y0) * pad || 1;
  return { x0: x0 - px, x1: x1 + px, y0: y0 - py, y1: y1 + py };
}

/** The ±tolerance band around a path, offset along its own normals. */
function toleranceBand(points: Pt[], tol: number): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    left.push([points[i][0] + nx * tol, points[i][1] + ny * tol]);
    right.push([points[i][0] - nx * tol, points[i][1] - ny * tol]);
  }
  return [...left, ...right.reverse()];
}

/** Seconds spent in the dwell bins at or beyond a value. */
function secondsPast(dwell: AnalysisDwell, value: number, above: boolean): number {
  const lo = dwell.lo ?? 0;
  const width = dwell.width ?? 1;
  return dwell.secs.reduce((total, secs, i) => {
    const centre = lo + width * (i + 0.5);
    return (above ? centre >= value : centre <= value) ? total + secs : total;
  }, 0);
}

/* ---------- shells ---------- */

function Card({
  title,
  note,
  collapsible = false,
  children,
}: {
  title: string;
  note?: React.ReactNode;
  /** Start as just the heading, with a button to show the rest. */
  collapsible?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(!collapsible);
  return (
    <section className="bg-white rounded-xl border border-sr-line overflow-hidden">
      <header className={`px-4 pt-3 ${open ? 'pb-2' : 'pb-3'} flex items-center justify-between gap-3`}>
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-sr-muted">{title}</h4>
        <span className="flex items-center gap-2">
          {note && <span className="text-[11px] text-gray-400">{note}</span>}
          {collapsible && (
            <button
              onClick={() => setOpen((v) => !v)}
              className="p-1 rounded-md text-sr-muted hover:bg-sr-shelf hover:text-sr-ink"
              title={open ? 'Minimise' : 'Maximise'}
              aria-label={open ? `Minimise ${title}` : `Maximise ${title}`}
              aria-expanded={open}
            >
              {open ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}
        </span>
      </header>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}

function SectionHead({ title, note, badge }: { title: string; note?: string; badge?: string }) {
  return (
    <div className="pt-1">
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-sr-body">{title}</h3>
        <span className="flex-1 h-px bg-gray-200" />
        {badge && (
          <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 border border-sr-line rounded-full px-2 py-0.5">
            {badge}
          </span>
        )}
      </div>
      {note && <p className="text-[11px] text-sr-muted mt-1">{note}</p>}
    </div>
  );
}

function Stat({
  label,
  value,
  unit,
  note,
  badge,
  onClick,
  title,
}: {
  label: string;
  value: string;
  unit?: string;
  note?: string;
  /** A small marker next to the label - used for "~approx" on a best-effort jump. */
  badge?: React.ReactNode;
  /** Present only when this reading has somewhere worth jumping to. */
  onClick?: () => void;
  title?: string;
}) {
  const content = (
    <>
      <span className="flex items-center justify-between gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{label}</span>
        {badge}
      </span>
      <p className="text-lg font-bold text-sr-ink leading-tight">
        {value}
        {unit && <span className="text-xs font-medium text-gray-400 ml-0.5">{unit}</span>}
      </p>
      {note && <p className="text-[10px] text-gray-400 leading-snug mt-0.5">{note}</p>}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className="flex-1 min-w-0 rounded-lg bg-sr-shelf px-3 py-2 text-left transition-colors hover:bg-sr-page"
      >
        {content}
      </button>
    );
  }
  return <div className="flex-1 min-w-0 bg-sr-shelf rounded-lg px-3 py-2">{content}</div>;
}

/* ---------- score ---------- */

function ScoreHeader({
  analysis,
  frameScore,
  faults,
}: {
  analysis: ClipAnalysis;
  frameScore: number | null;
  faults: number;
}) {
  const mean = analysis.summary?.mean_score ?? 0;
  const score = frameScore ?? mean;
  const verdict = verdictOf(score);
  const r = 26;
  const circumference = 2 * Math.PI * r;

  return (
    <div className="flex items-center gap-4">
      <svg width="68" height="68" viewBox="0 0 68 68" className="shrink-0">
        <circle cx="34" cy="34" r={r} fill="none" stroke="#e5e7eb" strokeWidth="6" />
        <circle
          cx="34"
          cy="34"
          r={r}
          fill="none"
          stroke={verdict.tone}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * circumference} ${circumference}`}
          transform="rotate(-90 34 34)"
        />
        <text x="34" y="40" textAnchor="middle" className="fill-gray-800 text-xl font-bold">
          {Math.round(score)}
        </text>
      </svg>
      <div className="min-w-0">
        <p className="text-base font-bold" style={{ color: verdict.tone }}>
          {verdict.label}
        </p>
        <p className="text-xs text-sr-muted">
          {faults} mandatory fault{faults === 1 ? '' : 's'} on this frame
        </p>
        <p className="text-xs text-gray-400 truncate">
          {analysis.exercise} · clip mean {mean.toFixed(1)}/100
        </p>
      </div>
    </div>
  );
}

/* ---------- at a glance ---------- */

const APPROX_BADGE = (
  <span
    className="shrink-0 whitespace-nowrap rounded-full bg-sr-primary-soft px-1.5 py-px text-[9px] font-semibold text-sr-primary-hover"
    title="Jumps to roughly when this happened - a best-effort match, not a pipeline-exact pointer."
  >
    ~approx
  </span>
);

/** The headline numbers for the whole clip, before any protocol is applied. */
function AtAGlance({
  analysis,
  reps,
  onSeek,
}: {
  analysis: ClipAnalysis;
  reps: AnalysisRep[];
  /** Absent when the replay has nowhere to seek to (e.g. no clip loaded); readings then stay non-interactive. */
  onSeek?: (frame: number, loop?: { start: number; end: number }) => void;
}) {
  const readings = (analysis.report.readings ?? []).filter((r) => !isHip(r.label)).slice(0, 4);
  if (!readings.length) return null;
  return (
    <>
      <SectionHead
        title="At a glance"
        note="The headline numbers for the whole clip — what the movement came to, before any protocol is applied."
        badge="Measured"
      />
      <div className="grid grid-cols-2 gap-2">
        {readings.map((r) => {
          const target = onSeek ? approxTargetFor(r, analysis, reps) : null;
          return (
            <Stat
              key={r.label}
              label={r.label}
              value={fmt(r.value)}
              unit={degOrUnit(r.unit)}
              note={r.note}
              badge={target ? APPROX_BADGE : undefined}
              title={target ? 'Jump to roughly when this happened (approximate)' : undefined}
              onClick={target ? () => onSeek!(target.frame, target.loop) : undefined}
            />
          );
        })}
      </div>
    </>
  );
}

/* ---------- check points ---------- */

function CheckPointCard({ name, range, frame }: { name: string; range: AnalysisRange; frame: number }) {
  const dwell = range.dwell;
  if (!dwell?.secs?.length) return null;

  const unit = degOrUnit(range.unit);
  const trace = range.trace;
  const live = trace && Number.isFinite(trace[frame]) ? trace[frame] : null;
  const lo = dwell.lo ?? range.min;
  const hi = dwell.hi ?? range.max;
  const mode = dwell.mode ?? lo;
  const score = range.score?.value;
  // The band it settled in is the threshold worth timing against: everything
  // past it is the part of the range the movement actually worked in.
  const edge = dwell.to ?? mode;
  const worksAbove = mode <= (lo + hi) / 2;
  const liveBin =
    live === null
      ? null
      : Math.max(0, Math.min(dwell.secs.length - 1, Math.floor(((live - lo) / (hi - lo || 1)) * dwell.secs.length)));

  return (
    <Card
      title={`Time at each ${name} ${range.unit === 'deg' ? 'angle' : 'height'}`}
      note={`${fmt(dwell.peakSeconds, 's')} tallest`}
    >
      <p className="text-xs mb-1">
        <strong className="text-sr-ink text-base tabular-nums">{fmt(mode, unit)}</strong>{' '}
        <span className="text-gray-400">held most</span>
      </p>
      <div className="relative">
        <svg viewBox="0 0 100 46" preserveAspectRatio="none" className="w-full h-24">
          <path
            d={areaPath(dwell.secs, 46)}
            fill={ACCENT}
            fillOpacity={0.14}
            stroke={ACCENT}
            strokeWidth={0.8}
            vectorEffect="non-scaling-stroke"
          />
          {liveBin !== null && (
            <line
              x1={(liveBin / (dwell.secs.length - 1)) * 100}
              x2={(liveBin / (dwell.secs.length - 1)) * 100}
              y1={0}
              y2={46}
              stroke="#374151"
              strokeWidth={0.6}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        <div className="flex justify-between text-[10px] text-gray-400 mt-1">
          <span>{fmt(lo, unit)}</span>
          <span>{fmt(dwell.total, 's')} of clip</span>
          <span>peak {fmt(hi, unit)}</span>
        </div>
      </div>

      {live !== null && liveBin !== null && (
        <p className="mt-2 rounded-lg bg-sr-shelf px-3 py-1.5 text-xs">
          <strong className="text-sr-ink tabular-nums">{fmt(live, unit)}</strong>{' '}
          <span className="text-sr-muted">
            {fmt(dwell.secs[liveBin], 's')} here · {Math.round((dwell.secs[liveBin] / (dwell.total || 1)) * 100)}% of
            the clip
          </span>
        </p>
      )}

      {score !== undefined && (
        <div className="mt-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wide text-sr-muted shrink-0 capitalize">
              {name} score
            </span>
            <span className="flex-1 h-1.5 rounded-full bg-sr-page overflow-hidden">
              <span
                className="block h-full rounded-full"
                style={{ width: `${score}%`, backgroundColor: score >= 60 ? OK : score >= 35 ? WARN : BAD }}
              />
            </span>
            <span className="text-xs font-bold text-sr-body shrink-0">
              {Math.round(score)}
              <span className="text-[10px] font-medium text-gray-400">/100</span>
            </span>
          </div>
          <p className="text-[11px] mt-1" style={{ color: WARN }}>
            Reached {fmt(hi, unit)}, worked at {fmt(mode, unit)}
          </p>
        </div>
      )}

      <div className="flex gap-2 mt-2">
        <Stat
          label={worksAbove ? `Time above ${fmt(edge, unit)}` : `Time below ${fmt(edge, unit)}`}
          value={fmt(secondsPast(dwell, edge, worksAbove))}
          unit="s"
        />
        <Stat label={`Time at ${fmt(mode, unit)}`} value={fmt(dwell.peakSeconds)} unit="s" />
      </div>
    </Card>
  );
}

/* ---------- repetitions ---------- */

function Repetitions({
  analysis,
  reps,
  fps,
  currentFrame,
  onRepClick,
}: {
  analysis: ClipAnalysis;
  reps: AnalysisRep[];
  fps: number;
  currentFrame: number;
  onRepClick: (index: number) => void;
}) {
  const repInfo = analysis.report.reps;
  const ranges = analysis.report.ranges ?? {};
  const signalKey =
    (analysis.report.jointPriority?.major ?? []).find((k) => !isHip(k) && ranges[k]?.trace) ??
    Object.keys(ranges).find((k) => !isHip(k));
  const signal = (signalKey && ranges[signalKey]?.trace) || [];
  const unit = degOrUnit(repInfo?.unit ?? (signalKey && ranges[signalKey]?.unit) ?? '');
  const peaks = reps.map((r) => r.peak ?? r.value ?? 0).filter((v) => v > 0);
  const meanPeak = peaks.length ? peaks.reduce((a, b) => a + b, 0) / peaks.length : 0;
  const tempos = reps.map((r) => r.tempo ?? r.seconds ?? (r.end - r.start) / (fps || 1)).filter((v) => v > 0);
  const meanTempo = tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : 0;
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const ups = reps.map((r) => r.upSeconds ?? 0).filter(Boolean);
  const downs = reps.map((r) => r.downSeconds ?? 0).filter(Boolean);
  const lowest = peaks.length ? Math.min(...peaks) : 0;
  const highest = peaks.length ? Math.max(...peaks) : 0;
  // How alike the peaks are, as the app puts it: the spread across them
  // against their average, so 100% is every rep to the same height.
  const evenness =
    peaks.length > 1 && meanPeak > 0 ? Math.max(0, Math.round((1 - (highest - lowest) / meanPeak) * 100)) : 100;
  const duration = analysis.report.clipSeconds ?? signal.length / (fps || 1);

  if (!reps.length) return null;

  return (
    <Card collapsible title="Repetitions" note={repInfo?.label ? `${repInfo.label.toLowerCase()} · up and back down` : undefined}>
      <p className="text-xs mb-2">
        <strong className="text-sr-ink text-base">{reps.length}</strong>{' '}
        <span className="text-gray-400">counted</span>
      </p>

      {signal.length > 1 && (
        <div className="relative bg-sr-shelf rounded-lg p-2">
          <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="w-full h-20">
            {/* Each rep as a band, so the count is legible against the trace. */}
            {reps.map((r, i) => (
              <rect
                key={r.index ?? i}
                x={(r.start / signal.length) * 100}
                width={Math.max(0.5, ((r.end - r.start) / signal.length) * 100)}
                y={0}
                height={40}
                fill={ACCENT}
                fillOpacity={i % 2 ? 0.05 : 0.1}
              />
            ))}
            <path
              d={fitPath(
                signal.map((v, i) => [i, v] as Pt),
                { x0: 0, x1: signal.length - 1, y0: Math.min(...signal), y1: Math.max(...signal) }
              )}
              fill="none"
              stroke={ACCENT}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              transform="scale(1,0.4)"
            />
            <line
              x1={(currentFrame / signal.length) * 100}
              x2={(currentFrame / signal.length) * 100}
              y1={0}
              y2={40}
              stroke="#374151"
              strokeWidth={0.6}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="flex justify-between text-[10px] text-gray-400">
            <span>0.0s</span>
            <span>{fmt(duration, 's')}</span>
          </div>
        </div>
      )}

      <div className="flex gap-2 my-3">
        <Stat
          label="Average peak"
          value={fmt(meanPeak)}
          unit={unit}
          note={`the highest point each of the ${reps.length} reps reached`}
        />
        <Stat
          label="Average time per rep"
          value={fmt(meanTempo)}
          unit="s"
          note={`lift-off to back down · ${fmt(mean(ups), 's')} up, ${fmt(mean(downs), 's')} down`}
        />
      </div>
      <Stat
        label="Peak height evenness"
        value={`${evenness}`}
        unit="%"
        note={`how alike those ${reps.length} peaks were · 100% is every repetition the same height, here ${fmt(
          lowest
        )} to ${fmt(highest, unit)}`}
      />

      <table className="w-full text-[11px] mt-3">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-gray-400">
            <th className="text-left font-semibold py-1">#</th>
            <th className="text-right font-semibold">Start</th>
            <th className="text-right font-semibold">Highest</th>
            <th className="text-right font-semibold">Up</th>
            <th className="text-right font-semibold">Down</th>
          </tr>
        </thead>
        <tbody>
          {reps.map((r, i) => {
            const live = currentFrame >= r.start && currentFrame <= r.end;
            return (
              <tr
                key={r.index ?? i}
                onClick={() => onRepClick(i)}
                className={`cursor-pointer tabular-nums ${live ? 'bg-sr-primary-soft' : 'hover:bg-sr-shelf'}`}
              >
                <td className="py-1 font-semibold text-sr-muted">{r.index ?? i + 1}</td>
                <td className="text-right text-sr-muted">{fmt(r.start / (fps || 1), 's')}</td>
                <td className="text-right font-semibold" style={{ color: WARN }}>
                  {fmt(r.peak ?? r.value, unit)}
                </td>
                <td className="text-right text-sr-muted">{fmt(r.upSeconds, 's')}</td>
                <td className="text-right text-sr-muted">{fmt(r.downSeconds, 's')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {peaks.length > 1 && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-semibold"
            style={{ backgroundColor: evenness >= 80 ? 'var(--pass-wash)' : 'var(--caution-wash)', color: evenness >= 80 ? OK : WARN }}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: evenness >= 80 ? OK : WARN }} />
            {evenness >= 80 ? 'Even across the set' : 'Uneven — check for fading'}
          </span>
          <span className="text-gray-400">
            {fmt(lowest)}–{fmt(highest, unit)} peaks
          </span>
        </p>
      )}
    </Card>
  );
}

/* ---------- rep by rep ---------- */

function RepByRep({
  analysis,
  reps,
  fps,
  currentFrame,
  onRepClick,
}: {
  analysis: ClipAnalysis;
  reps: AnalysisRep[];
  fps: number;
  currentFrame: number;
  onRepClick: (index: number) => void;
}) {
  const health = analysis.report.repHealth;
  if (!health || !reps.length) return null;
  const unit = health.unit ?? 's';
  const heightUnit = health.heightUnit ?? 'cm';

  return (
    <Card collapsible title="Rep by rep" note={health.mode ? health.mode.toUpperCase() : undefined}>
      <p className="text-[11px] text-sr-muted mb-2">
        Every rep scored on how long it was held and how high it was held, against the best in the set. Click one to
        jump to it.
      </p>
      <div className="space-y-2">
        {reps.map((r, i) => {
          const best = r.index === health.bestIndex;
          const live = currentFrame >= r.start && currentFrame <= r.end;
          const pct = r.pct ?? 0;
          return (
            <button
              key={r.index ?? i}
              onClick={() => onRepClick(i)}
              className={`w-full text-left rounded-lg px-3 py-2 transition ${
                live ? 'bg-sr-primary-soft ring-1 ring-sr-primary/30' : 'hover:bg-sr-shelf'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-sr-body w-11 shrink-0">Rep {r.index ?? i + 1}</span>
                <span className="relative flex-1 h-2 rounded-full bg-sr-page overflow-hidden">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${BAD}, ${WARN}, ${OK})` }}
                  />
                </span>
                <span
                  className="text-[11px] font-semibold shrink-0 w-10 text-right"
                  style={{ color: best ? OK : '#374151' }}
                >
                  {best ? 'Best' : `${pct}%`}
                </span>
                <span className="text-[11px] text-gray-400 tabular-nums shrink-0 w-10 text-right">
                  {fmt(r.start / (fps || 1), 's')}
                </span>
              </div>
              <div className="pl-[52px] mt-1 space-y-0.5 text-[11px] text-sr-muted tabular-nums">
                <p>
                  Held <strong className="text-sr-body">{fmt(r.value, unit)}</strong>{' '}
                  {r.holdPct ?? r.scores?.hold ?? 0}%
                </p>
                <p>
                  Height <strong className="text-sr-body">{fmt(r.height, heightUnit)}</strong>{' '}
                  {r.heightPct ?? r.scores?.height ?? 0}%
                </p>
                {r.scores?.tempo !== undefined && (
                  <p>
                    Tempo <strong className="text-sr-body">{fmt(r.tempo ?? r.seconds, 's')}</strong> {r.scores.tempo}%
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-sr-muted leading-snug mt-2">
        {reps.length} reps. Rep {health.bestIndex} scored best, against the best in the set ({fmt(health.best, unit)}{' '}
        held, {fmt(health.topHeight, heightUnit)} high). The set averaged {health.meanPct ?? '—'}%. The bar shades from
        red at 0 through yellow to green at the best.
      </p>
    </Card>
  );
}

/* ---------- line of action ---------- */

type HeelSide = NonNullable<ClipAnalysis['report']['heelSide']> & {
  trace?: { knee?: Pt[]; heel?: Pt[]; dev?: number[]; lat?: number[]; raise?: number[]; judged?: number[] };
  rest?: { hip?: Pt; knee?: Pt; heel?: Pt };
  ideal?: { points?: Pt[]; min?: Pt; max?: Pt; minDeg?: number; maxDeg?: number };
  tolCm?: number;
  topCm?: number;
  peakRaiseDeg?: number;
  front?: { tolCm?: number; peakCm?: number; spreadCm?: number; judgeFromCm?: number };
};

/** The leg as the reviewer sees it from the side: hip, knee and heel. */
function LegFromSide({ side, frame }: { side: HeelSide; frame: number }) {
  const heel = side.trace?.heel ?? [];
  const knee = side.trace?.knee ?? [];
  const ideal = side.ideal?.points ?? [];
  const rest = side.rest;
  if (!heel.length || !rest?.hip) return null;

  const at = Math.max(0, Math.min(heel.length - 1, frame));
  const leg: Pt[] = [rest.hip, knee[at] ?? rest.knee ?? heel[at], heel[at]];
  const restLeg: Pt[] = [rest.hip, rest.knee ?? rest.heel ?? rest.hip, rest.heel ?? rest.hip];
  const bounds = boundsOf([ideal.length ? ideal : heel, leg, restLeg]);
  const place = (p: Pt) => ({
    x: ((p[0] - bounds.x0) / (bounds.x1 - bounds.x0)) * 100,
    y: 100 - ((p[1] - bounds.y0) / (bounds.y1 - bounds.y0)) * 100,
  });
  const dev = side.trace?.dev?.[at];

  return (
    <Card
      title="Hip, knee and heel"
      note={
        <span>
          true scale · <strong className="text-sr-body">{fmt(dev !== undefined ? Math.abs(dev) : undefined)}cm</strong>{' '}
          off the line
        </span>
      }
    >
      <svg viewBox="0 0 100 100" className="w-full h-44 bg-sr-shelf rounded-lg" preserveAspectRatio="xMidYMid meet">
        {ideal.length > 1 && (
          <path
            d={fitPath(ideal, bounds)}
            fill="none"
            stroke="#6b7280"
            strokeWidth={1}
            strokeDasharray="3 2"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <path
          d={fitPath(restLeg, bounds)}
          fill="none"
          stroke="#d1d5db"
          strokeWidth={1.2}
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={fitPath(heel, bounds)}
          fill="none"
          stroke={ACCENT}
          strokeWidth={1}
          strokeOpacity={0.35}
          vectorEffect="non-scaling-stroke"
        />
        <path d={fitPath(leg, bounds)} fill="none" stroke="#111827" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
        {leg.map((p, i) => {
          const { x, y } = place(p);
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={1.8}
              fill={i === 2 ? ACCENT : '#ffffff'}
              stroke="#111827"
              strokeWidth={0.8}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
        {(['hip', 'knee', 'heel'] as const).map((label, i) => {
          const { x, y } = place(leg[i]);
          return (
            <text key={label} x={x} y={y - 3} textAnchor="middle" className="fill-gray-400" style={{ fontSize: 3.5 }}>
              {label}
            </text>
          );
        })}
      </svg>
      <p className="text-[11px] text-sr-muted leading-snug mt-2">
        The leg seen from the patient&apos;s side, hip on the left. Everything is measured from the hip, so it stays
        put. Faint is the leg as it rested; the dashed curve is the ideal path of the heel.
      </p>
    </Card>
  );
}

/** Close up on the heel: its trail against the ideal line and the band. */
function HeelAgainstIdeal({ side, frame }: { side: HeelSide; frame: number }) {
  const heel = side.trace?.heel ?? [];
  const ideal = side.ideal?.points ?? [];
  const dev = side.trace?.dev ?? [];
  const judged = side.trace?.judged ?? [];
  const tol = side.tolCm ?? 0;
  if (!heel.length || ideal.length < 2) return null;

  const at = Math.max(0, Math.min(heel.length - 1, frame));
  const band = tol ? toleranceBand(ideal, tol) : [];
  const bounds = boundsOf([ideal, heel, band.length ? band : ideal], 0.1);
  const place = (p: Pt) => ({
    x: ((p[0] - bounds.x0) / (bounds.x1 - bounds.x0)) * 100,
    y: 100 - ((p[1] - bounds.y0) / (bounds.y1 - bounds.y0)) * 100,
  });

  // The trail, coloured where it strays: amber near the edge of the band, red
  // across it. Frames with the heel still down are not judged, so they stay quiet.
  const segments: { d: string; stroke: string; opacity: number }[] = [];
  for (let i = 1; i < heel.length; i++) {
    const a = place(heel[i - 1]);
    const b = place(heel[i]);
    const off = Math.abs(dev[i] ?? 0);
    const isJudged = judged.length ? judged[i] === 1 : true;
    const stroke = !isJudged ? '#9ca3af' : off >= tol ? BAD : off >= tol * 0.7 ? WARN : ACCENT;
    segments.push({
      d: `M${a.x.toFixed(2)},${a.y.toFixed(2)} L${b.x.toFixed(2)},${b.y.toFixed(2)}`,
      stroke,
      opacity: isJudged ? 0.85 : 0.3,
    });
  }
  const dot = place(heel[at]);

  return (
    <Card title="The lift against the ideal line" note={tol ? `ideal line ±${fmt(tol)}cm` : undefined}>
      <svg viewBox="0 0 100 100" className="w-full h-48 bg-sr-shelf rounded-lg" preserveAspectRatio="xMidYMid meet">
        {band.length > 0 && <path d={`${fitPath(band, bounds)} Z`} fill="#9ca3af" fillOpacity={0.14} />}
        <path
          d={fitPath(ideal, bounds)}
          fill="none"
          stroke="#6b7280"
          strokeWidth={1}
          strokeDasharray="3 2"
          vectorEffect="non-scaling-stroke"
        />
        {(['min', 'max'] as const).map((key) => {
          const point = side.ideal?.[key];
          const deg = side.ideal?.[key === 'min' ? 'minDeg' : 'maxDeg'];
          if (!point) return null;
          const { x, y } = place(point);
          return (
            <g key={key}>
              <line
                x1={x - 4}
                y1={y}
                x2={x + 4}
                y2={y}
                stroke="#9ca3af"
                strokeWidth={0.8}
                vectorEffect="non-scaling-stroke"
              />
              <text x={x + 5} y={y + 1} className="fill-gray-400" style={{ fontSize: 3.2 }}>
                {deg}°
              </text>
            </g>
          );
        })}
        {segments.map((seg, i) => (
          <path
            key={i}
            d={seg.d}
            stroke={seg.stroke}
            strokeOpacity={seg.opacity}
            strokeWidth={1.4}
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <circle cx={dot.x} cy={dot.y} r={2} fill={ACCENT} stroke="#ffffff" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
      </svg>

      <div className="flex gap-2 mt-3">
        <Stat
          label="Off the line"
          value={fmt(dev[at] !== undefined ? Math.abs(dev[at]) : undefined)}
          unit="cm"
          note={tol ? `allowed ±${fmt(tol)}cm` : undefined}
        />
        <Stat
          label="Highest lift"
          value={fmt(side.topCm)}
          unit="cm"
          note={`raised ${fmt(side.trace?.raise?.[at] ?? side.peakRaiseDeg, '°')} here`}
        />
      </div>
      <p className="text-[11px] text-sr-muted leading-snug mt-2">
        The dashed curve is the path the heel takes when the leg is raised straight; the shaded band is how far it may
        stray. The trail is the heel — amber near the edge of the band, red across it. Frames with the heel resting are
        not judged.
      </p>
    </Card>
  );
}

/** The foot seen from in front: how far it strayed sideways as it lifted. */
function SideToSide({ side, frame }: { side: HeelSide; frame: number }) {
  const lat = side.trace?.lat ?? [];
  const heel = side.trace?.heel ?? [];
  const judged = side.trace?.judged ?? [];
  const tol = side.front?.tolCm ?? 0;
  if (!lat.length || !heel.length) return null;

  const height = heel.map((p) => p[1]);
  const widest = Math.max(tol * 1.4, ...lat.map(Math.abs));
  const bounds = { x0: -widest, x1: widest, y0: Math.min(...height), y1: Math.max(...height) };
  const place = (x: number, y: number) => ({
    x: ((x - bounds.x0) / (bounds.x1 - bounds.x0)) * 100,
    y: 100 - ((y - bounds.y0) / (bounds.y1 - bounds.y0)) * 100,
  });
  const at = Math.max(0, Math.min(lat.length - 1, frame));
  const dot = place(lat[at], height[at]);
  const centre = place(0, 0).x;
  const left = place(-tol, 0).x;
  const right = place(tol, 0).x;

  const segments: { d: string; stroke: string; opacity: number }[] = [];
  for (let i = 1; i < lat.length; i++) {
    const a = place(lat[i - 1], height[i - 1]);
    const b = place(lat[i], height[i]);
    const off = Math.abs(lat[i]);
    const isJudged = judged.length ? judged[i] === 1 : true;
    const stroke = !isJudged ? '#9ca3af' : off >= tol ? BAD : off >= tol * 0.7 ? WARN : ACCENT;
    segments.push({
      d: `M${a.x.toFixed(2)},${a.y.toFixed(2)} L${b.x.toFixed(2)},${b.y.toFixed(2)}`,
      stroke,
      opacity: isJudged ? 0.85 : 0.3,
    });
  }

  return (
    <Card title="Side to side, from the front" note={tol ? `allowed ${fmt(tol * 2)}cm wide` : undefined}>
      <svg viewBox="0 0 100 100" className="w-full h-44 bg-sr-shelf rounded-lg" preserveAspectRatio="none">
        <rect x={left} width={Math.max(0, right - left)} y={0} height={100} fill="#9ca3af" fillOpacity={0.12} />
        <line
          x1={centre}
          x2={centre}
          y1={0}
          y2={100}
          stroke="#6b7280"
          strokeWidth={0.8}
          strokeDasharray="3 2"
          vectorEffect="non-scaling-stroke"
        />
        {segments.map((seg, i) => (
          <path
            key={i}
            d={seg.d}
            stroke={seg.stroke}
            strokeOpacity={seg.opacity}
            strokeWidth={1.4}
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <circle cx={dot.x} cy={dot.y} r={2} fill={ACCENT} stroke="#ffffff" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[10px] text-gray-400 mt-1">
        <span>inward</span>
        <span>{side.front?.judgeFromCm ? `judged above ${fmt(side.front.judgeFromCm)}cm` : ''}</span>
        <span>outward</span>
      </div>

      <div className="mt-2">
        <Stat
          label="Side to side"
          value={fmt(Math.abs(lat[at]))}
          unit={lat[at] >= 0 ? 'cm outward' : 'cm inward'}
          note={tol ? `allowed ±${fmt(tol)}cm · ${fmt(side.front?.spreadCm)}cm total sway` : undefined}
        />
      </div>
      <p className="text-[11px] text-sr-muted leading-snug mt-2">
        The foot seen from in front: how far it moved sideways, against how high it had lifted. A straight lift rises in
        one plane, so the ideal is the dashed line through where it rested. A trail that zig-zags is the leg wobbling.
      </p>
    </Card>
  );
}

/* ---------- panel ---------- */

export default function AnalysisPanel({
  analysis,
  currentFrame,
  fps,
  onRepClick,
  hideScoreHeader = false,
  display = null,
  frameCount = 0,
  selectedCard = null,
  onSelectCard,
  onSeek,
  activeJoint = null,
  onJointClick,
  movements = null,
  openReachJoint = null,
}: {
  analysis: ClipAnalysis;
  currentFrame: number;
  fps: number;
  onRepClick: (index: number) => void;
  /** Set when the shell pins the verdict above the tabs instead. */
  hideScoreHeader?: boolean;
  /** The app's own cards (display.npz); without them, analysis.json's readings. */
  display?: ClipDisplay | null;
  frameCount?: number;
  selectedCard?: number | null;
  onSelectCard?: (index: number) => void;
  /** Lets "At a glance" jump to (and loop) its best-effort guess at a reading's frame; absent, those readings stay non-interactive. */
  onSeek?: (frame: number, loop?: { start: number; end: number }) => void;
  /** The joint angle table's currently pointed-at joint, kept in sync with a click on the figure. */
  activeJoint?: ActiveJoint | null;
  /** A number in the joint angle table was clicked, to point it out on the figure; absent, the table's numbers are read-only. */
  onJointClick?: (joint: string, side: 'left' | 'right') => void;
  /** Reach maps (movements.json), on a General/Initial assessment's digital goniometer clip only.
   *  The cards themselves float on the figure (JointCards, in the stage); this panel only shows
   *  the open one's map. */
  movements?: ClipMovements | null;
  openReachJoint?: OpenReachJoint | null;
}) {
  const reps = useMemo(() => analysisReps(analysis), [analysis]);
  const frameScore = analysis.timeline?.form_score?.[currentFrame];
  const faults = useMemo(() => {
    const timeline = analysis.timeline;
    if (!timeline) return 0;
    return Object.keys(timeline)
      .filter((k) => k.endsWith('_violated'))
      .reduce((n, k) => n + (timeline[k][currentFrame] ? 1 : 0), 0);
  }, [analysis, currentFrame]);

  const heelSide = analysis.report.heelSide as HeelSide | undefined;
  const ranges = analysis.report.ranges ?? {};
  const major = (analysis.report.jointPriority?.major ?? []).filter((k) => !isHip(k) && ranges[k]?.dwell);

  // On a digital-goniometer clip, the table reads the same file the floating
  // joint cards do (movements.json) rather than display.npz, so the two
  // never show different numbers for the same joint.
  const angleTable = useMemo(
    () => (movements ? angleTableFromMovements(movements, frameCount) : display ? buildAngleTable(display) : null),
    [display, movements, frameCount]
  );
  const [showAngleTable, setShowAngleTable] = useState(false);

  // The neck and the trunk get no card and no map; a file that maps only
  // those keeps today's screen, exactly as one with no file at all.
  const openReachMap = movements?.maps.find((m) => m.joint === openReachJoint?.joint) ?? null;
  const showReachMap = !!openReachMap;

  // A click on the body (or a card) changing the open joint draws the eye to
  // this panel - scrolled into view and briefly glowing - rather than leaving
  // the physio to notice the map changed on its own. Not on the clip's first
  // joint, only on an actual change.
  const reachSectionRef = useRef<HTMLDivElement>(null);
  const [reachFlash, setReachFlash] = useState(false);
  const prevReachJoint = useRef(openReachJoint?.joint);
  useEffect(() => {
    if (prevReachJoint.current === openReachJoint?.joint) return;
    prevReachJoint.current = openReachJoint?.joint;
    if (!openReachJoint) return;
    reachSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    // Both setState calls go through a timer rather than straight in the
    // effect body, which is what lets the "off" one fire 900ms after the
    // "on" one instead of needing a second effect to watch for it.
    const onTimer = setTimeout(() => setReachFlash(true), 0);
    const offTimer = setTimeout(() => setReachFlash(false), 900);
    return () => {
      clearTimeout(onTimer);
      clearTimeout(offTimer);
    };
  }, [openReachJoint]);

  return (
    <div className="flex flex-col gap-3">
      {!hideScoreHeader && (
        <ScoreHeader analysis={analysis} frameScore={Number.isFinite(frameScore) ? frameScore! : null} faults={faults} />
      )}

      {movements && showReachMap ? (
        <div
          ref={reachSectionRef}
          className={`flex flex-col gap-3 rounded-xl transition-shadow duration-500 ${
            reachFlash ? 'ring-2 ring-sr-primary ring-offset-2 ring-offset-sr-page' : 'ring-0'
          }`}
        >
          {/* The cards float on the figure itself (JointCards, over the stage);
              the panel holds the open one's map, same split as the app's own
              sheet. */}
          <SectionHead title="Digital goniometer" note="Tap a joint on the figure to see its reach map." badge="App" />
          <ReachMapCard movements={movements} map={openReachMap} frame={currentFrame} />
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <SectionHead
              title={showAngleTable ? 'Joint angles' : 'Readings'}
              note={
                showAngleTable
                  ? 'Every joint the pipeline measured, left leg beside right — straight from the app’s own numbers, live with the replay.'
                  : display && display.cards.length > 0 && onSelectCard
                    ? "The numbers the patient's app shows. Tap one to see when it happened on the figure; tap it again to let go."
                    : undefined
              }
              badge={showAngleTable ? 'Left · Right' : display && display.cards.length > 0 ? 'App' : undefined}
            />
            {angleTable && (
              <button
                type="button"
                onClick={() => setShowAngleTable((v) => !v)}
                title={showAngleTable ? 'Hide the joint angle table' : 'Show every joint angle, left vs right'}
                aria-label={showAngleTable ? 'Hide the joint angle table' : 'Show every joint angle, left vs right'}
                aria-pressed={showAngleTable}
                className={`shrink-0 p-1.5 rounded-md transition-colors ${
                  showAngleTable ? 'text-sr-primary bg-sr-primary-soft' : 'text-sr-muted hover:bg-sr-shelf hover:text-sr-ink'
                }`}
              >
                {showAngleTable ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            )}
          </div>

          {showAngleTable && angleTable ? (
            <AngleTable table={angleTable} frame={currentFrame} activeJoint={activeJoint} onJointClick={onJointClick} />
          ) : display && display.cards.length > 0 && onSelectCard ? (
            <ReadingCards
              display={display}
              frameCount={frameCount}
              fps={fps}
              selected={selectedCard}
              onSelect={onSelectCard}
            />
          ) : (
            <AtAGlance analysis={analysis} reps={reps} onSeek={onSeek} />
          )}
        </>
      )}

      {/* A range-of-motion assessment is read joint by joint, not by rep or
          score, so none of the exercise-scoring sections below apply to it. */}
      {!showReachMap && (
        <>
          {major.length > 0 && (
            <>
              <SectionHead
                title="Major check points"
                note="The joints this exercise is judged by — where in each one's range the clip spent its time, and how that scores."
                badge="Major"
              />
              {major.map((key) => (
                <CheckPointCard key={key} name={key} range={ranges[key]} frame={currentFrame} />
              ))}
            </>
          )}

          <SectionHead title="Repetitions (Beta testing)" note="Each repetition the engine counted." />
          <Repetitions analysis={analysis} reps={reps} fps={fps} currentFrame={currentFrame} onRepClick={onRepClick} />
          <RepByRep analysis={analysis} reps={reps} fps={fps} currentFrame={currentFrame} onRepClick={onRepClick} />

          {heelSide && (
            <>
              <SectionHead
                title="Line of action"
                note="Where the limb actually travelled, on the patient's own axes rather than the camera's. The shaded band is the corridor it should stay in."
              />
              <LegFromSide side={heelSide} frame={currentFrame} />
              <HeelAgainstIdeal side={heelSide} frame={currentFrame} />
              <SideToSide side={heelSide} frame={currentFrame} />
            </>
          )}
        </>
      )}
    </div>
  );
}
