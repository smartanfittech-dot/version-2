/**
 * Kinematics tab
 *
 * Port of the portal's KinematicsTab (itself a port of the floor app's
 * Summary/Advanced kinematics cards). Everything is derived from the clip the
 * avatar is playing: the per-frame joint angles it measures, the reps segmented
 * out of them, and the pipeline's per-frame posture rows.
 *
 * Summary  — verdict line, then FORM / RANGE OF MOTION / TEMPO story cards over
 *            per-rep strips, then the rep chips.
 * Advanced — joint pills, L vs R phase means, the raw angle/velocity/accel trace
 *            with rep bands and a live playhead, the consistency envelope, live
 *            joint-range bars and the numeric rep table.
 *
 * Clicking any rep — a strip cell, a bar, a chip, a trace band or a table row —
 * seeks the replay to that rep.
 */

'use client';

import React, { useMemo, useState } from 'react';
import { FileText, LineChart, Ruler, Timer } from '@/components/icons';
import { JOINT_LABELS, type JointKey } from '@/lib/anim/kinematics';
import type { AngleSeries } from '@/lib/anim/kinematics';
import { fillGaps, type RepBoundary, type RepDetail, type RepQuality } from '@/lib/anim/reps';

/* ---------- palette ---------- */

interface Tone {
  key: 'ok' | 'bad' | 'slow' | 'fast';
  hex: string;
  text: string;
  chipBg: string;
  chipText: string;
}

const C: Record<Tone['key'], Tone> = {
  ok: { key: 'ok', hex: '#10b981', text: 'text-sr-primary', chipBg: 'bg-sr-primary-soft', chipText: 'text-sr-primary-hover' },
  bad: { key: 'bad', hex: '#ef4444', text: 'text-red-600', chipBg: 'bg-red-50', chipText: 'text-red-700' },
  slow: { key: 'slow', hex: '#f59e0b', text: 'text-amber-600', chipBg: 'bg-amber-50', chipText: 'text-amber-700' },
  fast: { key: 'fast', hex: '#3b82f6', text: 'text-blue-600', chipBg: 'bg-blue-50', chipText: 'text-blue-700' },
};

interface JointGroup {
  name: string;
  label: string;
  left: JointKey;
  right: JointKey | null;
}

const BILATERAL: JointGroup[] = [
  { name: 'elbow', label: 'Elbow', left: 'elbowL', right: 'elbowR' },
  { name: 'knee', label: 'Knee', left: 'kneeL', right: 'kneeR' },
  { name: 'shoulder', label: 'Shoulder', left: 'shoulderL', right: 'shoulderR' },
  { name: 'hip', label: 'Hip', left: 'hipL', right: 'hipR' },
  { name: 'ankle', label: 'Ankle', left: 'ankleL', right: 'ankleR' },
];

const SINGLES: JointGroup[] = [
  { name: 'spine', label: 'Spine', left: 'spine', right: null },
  { name: 'neck', label: 'Neck', left: 'neck', right: null },
  { name: 'hipShoulderRot', label: 'Trunk Rot', left: 'hipShoulderRot', right: null },
];

const SLOW_FACTOR = 1.2;
const FAST_FACTOR = 0.8;
/** Average per-rep range below which a joint is a near-static key point. */
const MOVE_THRESHOLD = 10;

/* ---------- pure helpers ---------- */

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const rom = (a: number[]) => (a.length ? Math.max(...a) - Math.min(...a) : 0);

function median(a: number[]) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function fmtDuration(sec: number) {
  if (!sec || sec <= 0) return '—';
  const s = Math.round(sec);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** -1 falling · 0 flat · 1 rising · 2 volatile. */
function seriesTrend(v: number[]): -1 | 0 | 1 | 2 {
  if (v.length < 3) return 0;
  const third = Math.ceil(v.length / 3);
  const f = mean(v.slice(0, third));
  const l = mean(v.slice(v.length - third));
  const m = mean(v);
  const variance = mean(v.map((x) => (x - m) * (x - m)));
  const cv = Math.abs(m) < 1e-6 ? 0 : Math.sqrt(variance) / Math.abs(m);
  if (cv > 0.22) return 2;
  const base = Math.abs(f) < 1e-6 ? 1 : f;
  const delta = (l - f) / base;
  if (delta > 0.08) return 1;
  if (delta < -0.08) return -1;
  return 0;
}

/**
 * Slice a series to one rep by fractions of its length. Self-normalising, so a
 * series never has to share a frame scale with the rep boundaries.
 */
function sliceFraction(series: number[], f0: number, f1: number): number[] {
  const L = series.length;
  if (!L) return [];
  let a = Math.max(0, Math.min(L - 1, Math.round(f0 * (L - 1))));
  let b = Math.max(0, Math.min(L - 1, Math.round(f1 * (L - 1))));
  if (b < a) [a, b] = [b, a];
  if (b === a) {
    if (b < L - 1) b++;
    else if (a > 0) a--;
  }
  return series.slice(a, b + 1);
}

/** Fractional cut points [0, …, 1] from rep durations. */
function repCutsFrom(reps: RepBoundary[]): number[] {
  const spans = reps.map((r) => Math.max(1, Math.abs(r.endFrame - r.startFrame) || 1));
  const total = spans.reduce((a, b) => a + b, 0) || reps.length || 1;
  const cuts = [0];
  let acc = 0;
  for (const s of spans) {
    acc += s;
    cuts.push(acc / total);
  }
  cuts[cuts.length - 1] = 1;
  return cuts;
}

/** Linear resample to N phase bins. */
function resample(series: number[], N: number): number[] {
  const L = series.length;
  if (L === 0) return new Array(N).fill(0);
  if (L === 1) return new Array(N).fill(series[0]);
  const out = new Array<number>(N);
  for (let i = 0; i < N; i++) {
    const t = (i / (N - 1)) * (L - 1);
    const lo = Math.floor(t);
    const hi = Math.min(L - 1, lo + 1);
    const frac = t - lo;
    out[i] = series[lo] * (1 - frac) + series[hi] * frac;
  }
  return out;
}

/** Map the playback frame onto any series, however it is sampled. */
function sampleAtPlayhead(series: number[] | undefined, currentFrame: number, clockFrames: number) {
  const n = series?.length ?? 0;
  if (!n || !series) return null;
  if (n === clockFrames) return series[Math.max(0, Math.min(n - 1, currentFrame))] ?? null;
  if (!(clockFrames > 1)) return series[0] ?? null;
  const t = Math.max(0, Math.min(1, currentFrame / (clockFrames - 1)));
  return series[Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))))] ?? null;
}

/* ---------- story logic ---------- */

interface Story {
  status: string;
  color: Tone;
  tag: string;
  insight: string;
}

function formStory(quality: RepQuality, goodReps: number, total: number): Story {
  if (quality === 'poor')
    return { status: 'Bad Pose', color: C.bad, tag: 'form', insight: 'Posture broke down — most reps were out of position.' };
  if (quality === 'moderate')
    return { status: 'Moderate', color: C.slow, tag: 'form', insight: 'Form slipped on some reps — keep an eye on posture.' };
  return {
    status: 'Good Pose',
    color: C.ok,
    tag: 'form',
    insight: `Posture held clean — ${goodReps}/${total} reps in position.`,
  };
}

function romStory(depths: number[], meanL: number, meanR: number, bilateral: boolean): Story {
  const t = seriesTrend(depths);
  const denom = (meanL + meanR) / 2;
  const imbalance = bilateral && denom > 0 ? (Math.abs(meanL - meanR) / denom) * 100 : 0;
  if (t === -1)
    return { status: 'Shrinking', color: C.slow, tag: 'range', insight: 'Range shrank on the later reps — fatigue creeping in.' };
  if (bilateral && imbalance >= 15) {
    const heavier = meanR > meanL ? 'right' : 'left';
    return {
      status: 'Uneven',
      color: C.slow,
      tag: 'range',
      insight: `The ${heavier} side is moving through more range — work the balance.`,
    };
  }
  if (t === 2)
    return { status: 'Inconsistent', color: C.slow, tag: 'range', insight: 'Range varied rep to rep — aim for the same depth each time.' };
  return { status: 'Full', color: C.ok, tag: 'range', insight: 'Range stayed full and consistent across the set.' };
}

function tempoStory(durations: number[]): Story {
  const t = seriesTrend(durations);
  if (t === 1) return { status: 'Slowing', color: C.slow, tag: 'tempo', insight: 'Reps slowed as the set went on — fatigue showing.' };
  if (t === -1) return { status: 'Rushing', color: C.fast, tag: 'tempo', insight: 'Reps sped up — keep the tempo controlled.' };
  if (t === 2) return { status: 'Inconsistent', color: C.slow, tag: 'tempo', insight: 'Tempo varied from rep to rep — cue a steady count.' };
  return { status: 'Controlled', color: C.ok, tag: 'tempo', insight: 'Tempo stayed steady and controlled.' };
}

/* ---------- metrics ---------- */

interface PerRep {
  index: number;
  duration: number;
  quality: RepQuality;
  score: number;
  flags: string[];
  hasData: boolean;
  romByJoint: Partial<Record<JointKey, number>>;
}

interface GroupWithSeries extends JointGroup {
  bilateral: boolean;
  setRom: number;
}

interface GroupRom {
  depths: number[];
  avg: number;
  meanL: number;
  meanR: number;
  story: Story;
}

interface Kin {
  reps: PerRep[];
  groups: GroupWithSeries[];
  groupRom: Record<string, GroupRom>;
  angleSeries: Partial<Record<JointKey, number[]>>;
  hasAngles: boolean;
  repCuts: number[];
  medianDur: number;
  durations: number[];
  tStory: Story;
  fStory: Story;
  verdict: RepQuality;
  goodReps: number;
  anyForm: boolean;
  slowThreshold: number;
  fastThreshold: number;
}

function useKinMetrics({
  reps,
  repDetails,
  angles,
  fps,
}: {
  reps: RepBoundary[];
  repDetails: RepDetail[];
  angles: AngleSeries | null;
  fps: number;
}): Kin | null {
  return useMemo(() => {
    if (!reps.length) return null;

    const angleSeries: Partial<Record<JointKey, number[]>> = {};
    (Object.keys(JOINT_LABELS) as JointKey[]).forEach((j) => {
      const s = angles?.[j];
      angleSeries[j] = Array.isArray(s) && s.length ? fillGaps(s) : [];
    });
    const hasAngles = Object.values(angleSeries).some((s) => (s?.length ?? 0) > 0);

    const repCuts = repCutsFrom(reps);

    const groups: GroupWithSeries[] = [];
    [...BILATERAL, ...SINGLES].forEach((g) => {
      const lSeries = angleSeries[g.left] ?? [];
      const rSeries = g.right ? (angleSeries[g.right] ?? []) : [];
      if (!lSeries.length && !rSeries.length) return;
      groups.push({
        ...g,
        bilateral: !!(g.right && rSeries.length),
        setRom: Math.max(rom(lSeries), rom(rSeries)),
      });
    });

    const detailByIndex = new Map(repDetails.map((d) => [d.index, d]));

    const perRep: PerRep[] = reps.map((rep, i) => {
      const d = detailByIndex.get(i + 1);
      const romByJoint: Partial<Record<JointKey, number>> = {};
      if (hasAngles) {
        (Object.keys(JOINT_LABELS) as JointKey[]).forEach((j) => {
          const seg = sliceFraction(angleSeries[j] ?? [], repCuts[i], repCuts[i + 1]);
          if (seg.length) romByJoint[j] = rom(seg);
        });
      }
      return {
        index: i + 1,
        duration: fps > 0 ? Math.abs(rep.endFrame - rep.startFrame) / fps : 0,
        quality: d?.quality ?? 'good',
        score: d?.score ?? 0,
        flags: d?.flags ?? [],
        hasData: !!d?.hasData,
        romByJoint,
      };
    });

    const durations = perRep.map((r) => r.duration);
    const medianDur = median(durations);
    const tStory = tempoStory(durations);

    const qCount: Record<RepQuality, number> = { good: 0, moderate: 0, poor: 0 };
    perRep.forEach((r) => {
      qCount[r.quality] += 1;
    });
    let verdict: RepQuality = 'good';
    (['good', 'moderate', 'poor'] as RepQuality[]).forEach((q) => {
      if (qCount[q] >= qCount[verdict]) verdict = q;
    });
    const goodReps = qCount.good;
    const anyForm = perRep.some((r) => r.hasData);
    const fStory = formStory(verdict, goodReps, perRep.length);

    const groupRom: Record<string, GroupRom> = {};
    groups.forEach((g) => {
      const depths = perRep.map((r) => {
        const l = r.romByJoint[g.left];
        const rr = g.right ? r.romByJoint[g.right] : undefined;
        if (l == null && rr == null) return 0;
        if (g.bilateral && l != null && rr != null) return (l + rr) / 2;
        return l ?? rr ?? 0;
      });
      const meanL = mean(perRep.map((r) => r.romByJoint[g.left]).filter((v): v is number => v != null));
      const meanR = g.right
        ? mean(perRep.map((r) => r.romByJoint[g.right as JointKey]).filter((v): v is number => v != null))
        : 0;
      groupRom[g.name] = {
        depths,
        avg: mean(depths.filter((v) => v > 0)),
        meanL,
        meanR,
        story: romStory(depths, meanL, meanR, g.bilateral),
      };
    });

    // Rank by real per-rep movement, not the noise-sensitive whole-clip span:
    // an atan2-based trace like Trunk Rot can spike without the joint moving.
    const repMedian = (name: string) => {
      const d = (groupRom[name]?.depths ?? []).filter((v) => v > 0);
      return d.length ? median(d) : 0;
    };
    groups.sort((a, b) => repMedian(b.name) - repMedian(a.name) || b.setRom - a.setRom);

    const moved = groups.filter((g) => (groupRom[g.name]?.avg ?? 0) >= MOVE_THRESHOLD);
    const shownGroups = moved.length ? moved : groups.slice(0, 1);

    return {
      reps: perRep,
      groups: shownGroups,
      groupRom,
      angleSeries,
      hasAngles,
      repCuts,
      medianDur,
      durations,
      tStory,
      fStory,
      verdict,
      goodReps,
      anyForm,
      slowThreshold: medianDur * SLOW_FACTOR,
      fastThreshold: medianDur * FAST_FACTOR,
    };
  }, [reps, repDetails, angles, fps]);
}

/* ---------- atoms ---------- */

function StatusChip({ story }: { story: Story }) {
  return (
    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded ${story.color.chipBg} ${story.color.chipText}`}>
      {story.status}
    </span>
  );
}

function StoryCard({
  icon,
  title,
  subtitle,
  story,
  keyNumber,
  keyLabel,
  legend,
  children,
  insight,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  story: Story;
  keyNumber: React.ReactNode;
  keyLabel: string;
  legend?: React.ReactNode;
  children?: React.ReactNode;
  insight?: string;
}) {
  return (
    <div className="bg-white rounded-lg p-3 border border-sr-line">
      <div className="flex items-center gap-1.5 mb-2">
        <span className="text-gray-400">{icon}</span>
        <span className="text-[11px] font-extrabold text-sr-body tracking-wider">{title}</span>
        {subtitle && <span className="text-[10px] font-semibold text-gray-400">{subtitle}</span>}
        <span className="ml-auto">
          <StatusChip story={story} />
        </span>
      </div>
      <div className="flex items-end gap-1.5 mb-2">
        <span className="text-3xl font-extrabold text-sr-ink leading-none">{keyNumber}</span>
        <span className="text-xs text-gray-400 mb-0.5">{keyLabel}</span>
        {legend && <span className="ml-auto">{legend}</span>}
      </div>
      {children}
      {insight && <p className="text-xs text-sr-muted mt-2 leading-snug">{insight}</p>}
    </div>
  );
}

function RepBarRow({
  values,
  colors,
  scale,
  height = 34,
  onBarClick,
  activeIndex = -1,
}: {
  values: number[];
  colors: string[];
  scale: number;
  height?: number;
  onBarClick?: ((index: number) => void) | null;
  activeIndex?: number;
}) {
  const max = scale || Math.max(1, ...values);
  const clickable = typeof onBarClick === 'function';
  return (
    <div className="flex items-end gap-[3px]" style={{ height }}>
      {values.map((v, i) => {
        const h = Math.max(3, Math.min(height, (v / max) * height));
        const active = i === activeIndex;
        return (
          <div
            key={i}
            role={clickable ? 'button' : undefined}
            title={clickable ? `Rep ${i + 1} — click to view` : undefined}
            onClick={clickable ? () => onBarClick?.(i) : undefined}
            className={`flex-1 rounded-t transition-all ${clickable ? 'cursor-pointer hover:brightness-110' : ''} ${
              active ? 'ring-2 ring-gray-900 ring-offset-1' : ''
            }`}
            style={{ height: h, backgroundColor: colors[i], opacity: activeIndex >= 0 && !active ? 0.4 : 1 }}
          />
        );
      })}
    </div>
  );
}

function LegendDot({ hex, label }: { hex: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sr-muted">
      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: hex }} />
      {label}
    </span>
  );
}

/* ---------- summary ---------- */

function SummaryView({
  kin,
  durationSec,
  selectedGroup,
  onRepClick,
  currentRepIndex,
}: {
  kin: Kin;
  durationSec: number;
  selectedGroup: GroupWithSeries | null;
  onRepClick?: ((index: number) => void) | null;
  currentRepIndex: number;
}) {
  const { reps, fStory, tStory, verdict, goodReps, anyForm, medianDur, durations, slowThreshold, fastThreshold } = kin;
  const gr = selectedGroup ? kin.groupRom[selectedGroup.name] : null;
  const rStory = gr?.story ?? null;

  const stories = [fStory, tStory, ...(rStory ? [rStory] : [])];
  const goodCount = stories.filter((s) => s.color.key === 'ok').length;
  const allGood = goodCount === stories.length;
  const vColor = allGood ? C.ok : goodCount >= stories.length - 1 ? C.slow : C.bad;
  const vText = allGood ? 'GOOD' : goodCount >= 1 ? 'OK' : 'NEEDS WORK';
  const weak = stories.filter((s) => s.color.key !== 'ok').map((s) => s.tag);
  const headline = allGood
    ? 'Strong set — form, range and tempo all held up.'
    : `Solid overall — keep an eye on ${weak.join(' and ')}.`;

  const formColors = reps.map((r) => (r.quality === 'poor' ? C.bad.hex : r.quality === 'moderate' ? C.slow.hex : C.ok.hex));
  const postureLabel = verdict === 'poor' ? 'Bad Pose' : verdict === 'moderate' ? 'Moderate' : 'Good Pose';
  const tempoColors = durations.map((d) => (d > slowThreshold ? C.slow.hex : d < fastThreshold ? C.fast.hex : C.ok.hex));
  const clickable = typeof onRepClick === 'function';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <Timer size={14} className="text-gray-400" />
        <span className="text-xs font-semibold text-sr-body">
          {fmtDuration(durationSec)} · {reps.length} {reps.length === 1 ? 'rep' : 'reps'}
        </span>
        <span className={`ml-auto text-[10px] font-extrabold px-2 py-0.5 rounded ${vColor.chipBg} ${vColor.chipText}`}>
          {vText}
        </span>
      </div>
      <p className={`text-sm font-bold leading-snug ${vColor.text}`}>{headline}</p>

      <StoryCard
        icon={<FileText size={14} />}
        title="FORM"
        story={fStory}
        keyNumber={postureLabel}
        keyLabel="posture"
        subtitle={`${goodReps}/${reps.length} clean`}
        insight={anyForm ? fStory.insight : 'No posture analysis shipped with this clip yet.'}
      >
        <div className="flex items-center gap-[3px] h-7">
          {reps.map((r, i) => {
            const active = i === currentRepIndex;
            return (
              <div
                key={r.index}
                role={clickable ? 'button' : undefined}
                title={clickable ? `Rep ${i + 1} — click to view` : undefined}
                onClick={clickable ? () => onRepClick?.(i) : undefined}
                className={`flex-1 h-full rounded transition-all ${clickable ? 'cursor-pointer hover:brightness-110' : ''} ${
                  active ? 'ring-2 ring-gray-900 ring-offset-1' : ''
                }`}
                style={{
                  backgroundColor: anyForm ? formColors[i] : '#e5e7eb',
                  opacity: currentRepIndex >= 0 && !active ? 0.4 : 1,
                }}
              />
            );
          })}
        </div>
      </StoryCard>

      {gr && selectedGroup && rStory && (
        <StoryCard
          icon={<Ruler size={14} />}
          title="RANGE OF MOTION"
          story={rStory}
          subtitle={selectedGroup.label}
          keyNumber={Math.round(gr.avg)}
          keyLabel="° avg"
          legend={
            selectedGroup.bilateral ? (
              <span className="flex items-center gap-2">
                <LegendDot hex={C.fast.hex} label="L" />
                <LegendDot hex={C.slow.hex} label="R" />
              </span>
            ) : null
          }
          insight={rStory.insight}
        >
          {selectedGroup.bilateral && selectedGroup.right ? (
            <div className="space-y-1">
              {[selectedGroup.left, selectedGroup.right].map((side, idx) => (
                <RepBarRow
                  key={side}
                  values={reps.map((r) => r.romByJoint[side] ?? 0)}
                  colors={reps.map(() => (idx === 0 ? C.fast.hex : C.slow.hex))}
                  scale={Math.max(
                    gr.meanL,
                    gr.meanR,
                    ...reps.flatMap((r) => [
                      r.romByJoint[selectedGroup.left] ?? 0,
                      r.romByJoint[selectedGroup.right as JointKey] ?? 0,
                    ]),
                    1
                  )}
                  height={26}
                  onBarClick={onRepClick}
                  activeIndex={currentRepIndex}
                />
              ))}
            </div>
          ) : (
            <RepBarRow
              values={gr.depths}
              colors={gr.depths.map(() => C.ok.hex)}
              scale={Math.max(...gr.depths, 1)}
              height={34}
              onBarClick={onRepClick}
              activeIndex={currentRepIndex}
            />
          )}
        </StoryCard>
      )}

      <StoryCard
        icon={<Timer size={14} />}
        title="TEMPO"
        story={tStory}
        keyNumber={medianDur.toFixed(1)}
        keyLabel="s / rep"
        insight={tStory.insight}
      >
        <RepBarRow
          values={durations}
          colors={tempoColors}
          scale={Math.max(...durations, 1)}
          height={32}
          onBarClick={onRepClick}
          activeIndex={currentRepIndex}
        />
      </StoryCard>

      <RepBreakdown kin={kin} onRepClick={onRepClick} currentRepIndex={currentRepIndex} />
    </div>
  );
}

function RepBreakdown({
  kin,
  onRepClick,
  currentRepIndex,
}: {
  kin: Kin;
  onRepClick?: ((index: number) => void) | null;
  currentRepIndex: number;
}) {
  const { reps, slowThreshold } = kin;
  const clickable = typeof onRepClick === 'function';
  return (
    <div className="bg-white rounded-lg p-3 border border-sr-line">
      <div className="flex items-center justify-between mb-2">
        <p className="text-[11px] font-extrabold text-sr-body tracking-wider">REPS</p>
        {clickable && <span className="text-[9px] text-gray-400">tap a rep to view it</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {reps.map((r) => {
          const ok = r.quality === 'good' && r.flags.length === 0;
          const col = ok ? C.ok : C.bad;
          const slow = r.duration > slowThreshold;
          const active = r.index - 1 === currentRepIndex;
          return (
            <button
              key={r.index}
              type="button"
              disabled={!clickable}
              onClick={clickable ? () => onRepClick?.(r.index - 1) : undefined}
              className={`flex items-center gap-1 rounded-md border px-1.5 py-1 transition ${col.chipBg} ${
                clickable ? 'cursor-pointer hover:brightness-105' : ''
              } ${active ? 'ring-2 ring-gray-900 ring-offset-1' : ''}`}
              style={{ borderColor: slow ? C.slow.hex : 'transparent' }}
              title={`Rep ${r.index} · ${r.duration.toFixed(1)}s · ${r.quality}`}
            >
              <span className={`text-[10px] font-bold ${col.chipText}`}>R{r.index}</span>
              <span className="text-[10px] text-sr-muted">{r.duration.toFixed(1)}s</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RepDetailTable({
  kin,
  selectedGroup,
  onRepClick,
  currentRepIndex,
}: {
  kin: Kin;
  selectedGroup: GroupWithSeries | null;
  onRepClick?: ((index: number) => void) | null;
  currentRepIndex: number;
}) {
  const { reps, slowThreshold, fastThreshold } = kin;
  const clickable = typeof onRepClick === 'function';
  if (!reps.length) return null;

  const romOf = (r: PerRep) => {
    if (!selectedGroup) return null;
    const l = r.romByJoint[selectedGroup.left];
    const rr = selectedGroup.right ? r.romByJoint[selectedGroup.right] : undefined;
    if (l == null && rr == null) return null;
    if (selectedGroup.bilateral && l != null && rr != null) return (l + rr) / 2;
    return l ?? rr ?? null;
  };

  return (
    <div className="bg-white rounded-lg p-3 border border-sr-line">
      <div className="flex items-center justify-between mb-1.5">
        <p className="text-[11px] font-extrabold text-sr-body tracking-wider">REP DETAIL</p>
        {clickable && <span className="text-[9px] text-gray-400">tap a rep to loop it</span>}
      </div>
      <div className="flex items-center gap-2 px-1 pb-1 text-[9px] font-semibold text-gray-400 border-b border-sr-line">
        <span className="w-7 shrink-0">REP</span>
        <span className="flex-1 text-right">TEMPO</span>
        <span className="flex-1 text-right truncate">{selectedGroup ? `${selectedGroup.label} ROM` : 'ROM'}</span>
        <span className="w-12 shrink-0 text-right">FORM</span>
      </div>
      <div className="max-h-44 overflow-y-auto divide-y divide-gray-50">
        {reps.map((r) => {
          const i = r.index - 1;
          const active = i === currentRepIndex;
          const q = r.quality === 'poor' ? C.bad : r.quality === 'moderate' ? C.slow : C.ok;
          const tempo = r.duration > slowThreshold ? C.slow : r.duration < fastThreshold ? C.fast : C.ok;
          const romV = romOf(r);
          return (
            <button
              key={r.index}
              type="button"
              disabled={!clickable}
              onClick={clickable ? () => onRepClick?.(i) : undefined}
              title={`Rep ${r.index} · ${r.duration.toFixed(1)}s · ${r.quality}`}
              className={`w-full flex items-center gap-2 px-1 py-1.5 text-left transition ${
                clickable ? 'cursor-pointer hover:bg-sr-shelf' : 'cursor-default'
              } ${active ? 'bg-blue-50' : ''}`}
            >
              <span className={`w-7 shrink-0 text-[10px] font-bold ${active ? 'text-blue-700' : 'text-sr-body'}`}>
                R{r.index}
              </span>
              <span className={`flex-1 text-right text-[10px] font-semibold ${tempo.text}`}>
                {r.duration.toFixed(1)}s
              </span>
              <span className="flex-1 text-right text-[10px] font-semibold text-sr-body">
                {romV != null ? `${Math.round(romV)}°` : '—'}
              </span>
              <span className="w-12 shrink-0 text-right">
                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${q.chipBg} ${q.chipText}`}>
                  {r.quality === 'poor' ? 'Poor' : r.quality === 'moderate' ? 'Mod' : 'Good'}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- advanced ---------- */

type KinMode = 'angle' | 'velocity' | 'accel';

const KIN_MODES: { key: KinMode; label: string; unit: string; hex: string }[] = [
  { key: 'angle', label: 'Angle', unit: '°', hex: C.fast.hex },
  { key: 'velocity', label: 'Velocity', unit: '°/s', hex: C.ok.hex },
  { key: 'accel', label: 'Accel', unit: '°/s²', hex: C.slow.hex },
];

function derive(series: number[], mode: KinMode, fps: number): number[] {
  if (mode === 'angle') return series;
  const v: number[] = [];
  for (let i = 1; i < series.length; i++) v.push((series[i] - series[i - 1]) * fps);
  if (mode === 'velocity') return v;
  const a: number[] = [];
  for (let i = 1; i < v.length; i++) a.push((v[i] - v[i - 1]) * fps);
  return a;
}

function AdvancedView({
  kin,
  selectedGroup,
  setSelectedGroup,
  clockFrames,
  fps,
  currentFrame,
  onRepClick,
  currentRepIndex,
}: {
  kin: Kin;
  selectedGroup: GroupWithSeries | null;
  setSelectedGroup: (g: GroupWithSeries) => void;
  clockFrames: number;
  fps: number;
  currentFrame: number;
  onRepClick?: ((index: number) => void) | null;
  currentRepIndex: number;
}) {
  const [mode, setMode] = useState<KinMode>('angle');
  const { groups, hasAngles } = kin;
  const g = selectedGroup;
  const modeMeta = KIN_MODES.find((m) => m.key === mode)!;

  const memo = useMemo(() => {
    if (!g || !hasAngles) return null;
    const left = kin.angleSeries[g.left] ?? [];
    const right = g.right ? (kin.angleSeries[g.right] ?? []) : [];
    const pk: JointKey = g.bilateral && g.right ? (rom(left) >= rom(right) ? g.left : g.right) : g.left;
    const series = kin.angleSeries[pk] ?? [];
    const N = 48;
    const cuts = kin.repCuts;
    const repIdxs = kin.reps.map((_, i) => i);
    const bands = repIdxs.map((i) => ({
      start: cuts[i],
      end: cuts[i + 1],
      slow: (kin.reps[i]?.duration ?? 0) > kin.slowThreshold,
    }));
    const pCurves = repIdxs.map((i) => resample(sliceFraction(series, cuts[i], cuts[i + 1]), N));
    const phaseMean = new Array(N).fill(0).map((_, i) => mean(pCurves.map((c) => c[i])));
    const phaseSd = new Array(N).fill(0).map((_, i) => {
      const col = pCurves.map((c) => c[i]);
      const m = mean(col);
      return Math.sqrt(mean(col.map((x) => (x - m) * (x - m))));
    });

    let lMean: number[] | null = null;
    let rMean: number[] | null = null;
    if (g.bilateral && g.right) {
      const lCurves = repIdxs.map((i) => resample(sliceFraction(left, cuts[i], cuts[i + 1]), N));
      const rCurves = repIdxs.map((i) => resample(sliceFraction(right, cuts[i], cuts[i + 1]), N));
      lMean = new Array(N).fill(0).map((_, i) => mean(lCurves.map((c) => c[i])));
      rMean = new Array(N).fill(0).map((_, i) => mean(rCurves.map((c) => c[i])));
    }

    const seriesFor = (key: JointKey) => derive(kin.angleSeries[key] ?? [], mode, fps);

    return {
      primaryKey: pk,
      traceSeries: seriesFor(pk),
      traceLeft: g.bilateral ? seriesFor(g.left) : null,
      traceRight: g.bilateral && g.right ? seriesFor(g.right) : null,
      bands,
      phaseMean,
      phaseSd,
      phaseCurvesLen: pCurves.length,
      lMean,
      rMean,
    };
  }, [kin, g, hasAngles, mode, fps]);

  const jointRangeBars = useMemo(() => {
    if (!hasAngles) return null;
    const entries: { key: JointKey; label: string; lo: number; hi: number; rom: number }[] = [];
    (Object.entries(kin.angleSeries) as [JointKey, number[]][]).forEach(([key, series]) => {
      if (!series?.length) return;
      let lo = Infinity;
      let hi = -Infinity;
      for (const v of series) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (lo === Infinity || hi - lo <= 1) return;
      entries.push({ key, label: JOINT_LABELS[key] ?? key, lo, hi, rom: hi - lo });
    });
    entries.sort((a, b) => b.rom - a.rom);
    const joints = entries.slice(0, 5);
    if (!joints.length) return null;
    const scaleMin = Math.min(...joints.map((j) => j.lo));
    let scaleMax = Math.max(...joints.map((j) => j.hi));
    if (scaleMax - scaleMin < 1) scaleMax = scaleMin + 1;
    return { joints, scaleMin, span: scaleMax - scaleMin };
  }, [kin, hasAngles]);

  if (!hasAngles || !g || !memo) {
    return (
      <div className="bg-white rounded-lg p-4 border border-sr-line text-center">
        <p className="text-xs text-gray-400">
          Per-frame joint angles aren&apos;t available for this recording, so the advanced traces can&apos;t be
          drawn. The Summary tab still works from rep timing and form data.
        </p>
      </div>
    );
  }

  const { primaryKey, traceSeries, traceLeft, traceRight, bands, phaseMean, phaseSd, phaseCurvesLen, lMean, rMean } =
    memo;
  const dualTrace = !!(g.bilateral && (traceLeft?.length ?? 0) >= 2 && (traceRight?.length ?? 0) >= 2);
  const liveJointValue = (key: JointKey) => sampleAtPlayhead(kin.angleSeries[key], currentFrame, clockFrames);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1.5">
        {groups.map((grp) => (
          <button
            key={grp.name}
            onClick={() => setSelectedGroup(grp)}
            className={`text-[11px] font-semibold px-2 py-1 rounded-md border transition ${
              grp.name === g.name
                ? 'bg-blue-50 border-blue-300 text-blue-700'
                : 'bg-white border-sr-line text-sr-muted hover:bg-sr-shelf'
            }`}
          >
            {grp.label}
            {grp.bilateral ? ' ⇄' : ''}
          </button>
        ))}
      </div>

      {g.bilateral && lMean && rMean && (
        <div className="bg-white rounded-lg p-3 border border-sr-line">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-extrabold text-sr-body tracking-wider">L vs R</span>
            <span className="flex items-center gap-2">
              <LegendDot hex={C.fast.hex} label="L" />
              <LegendDot hex={C.slow.hex} label="R" />
            </span>
          </div>
          <LRChart lMean={lMean} rMean={rMean} />
        </div>
      )}

      <div className="bg-white rounded-lg p-3 border border-sr-line">
        <div className="flex items-center justify-between mb-1.5 gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] font-extrabold text-sr-body tracking-wider truncate">
              {dualTrace ? g.label : JOINT_LABELS[primaryKey]} · {modeMeta.label}
            </span>
            {dualTrace && (
              <span className="flex items-center gap-1.5 shrink-0">
                <LegendDot hex={C.fast.hex} label="L" />
                <LegendDot hex={C.slow.hex} label="R" />
              </span>
            )}
          </div>
          <div className="flex gap-1 shrink-0">
            {KIN_MODES.map((m) => (
              <button
                key={m.key}
                onClick={() => setMode(m.key)}
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                  mode === m.key ? 'bg-gray-800 text-white' : 'bg-sr-page text-sr-muted'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <TraceChart
          series={dualTrace ? (traceLeft ?? []) : traceSeries}
          series2={dualTrace ? traceRight : null}
          bands={bands}
          playhead={clockFrames > 1 ? currentFrame / (clockFrames - 1) : 0}
          color={dualTrace ? C.fast.hex : modeMeta.hex}
          color2={dualTrace ? C.slow.hex : null}
          signed={mode !== 'angle'}
          unit={modeMeta.unit}
          activeIndex={currentRepIndex}
          onBandClick={onRepClick}
        />
      </div>

      {phaseCurvesLen >= 2 && (
        <div className="bg-white rounded-lg p-3 border border-sr-line">
          <span className="text-[11px] font-extrabold text-sr-body tracking-wider">CONSISTENCY</span>
          <p className="text-[10px] text-gray-400 mb-1">Mean ±1σ across reps · rep phase 0–100%</p>
          <EnvelopeChart meanArr={phaseMean} sdArr={phaseSd} color={C.fast.hex} />
        </div>
      )}

      {jointRangeBars && (
        <div className="bg-white rounded-lg p-3 border border-sr-line">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-sr-body tracking-wider">JOINT RANGE</span>
            {g.bilateral && (
              <span className="flex items-center gap-1.5 shrink-0">
                <LegendDot hex={C.fast.hex} label="L" />
                <LegendDot hex={C.slow.hex} label="R" />
              </span>
            )}
          </div>
          <p className="text-[10px] text-gray-400 mb-2">min → max · dot = live</p>
          <div className="space-y-1.5">
            {jointRangeBars.joints.map((j) => {
              const { scaleMin, span } = jointRangeBars;
              const isRight = !!(g.right && j.key === g.right);
              const isLeft = !!(g.bilateral && j.key === g.left);
              const sel = isRight || isLeft || j.key === g.left;
              const hex = isRight ? C.slow.hex : isLeft ? C.fast.hex : sel ? '#334155' : '#94a3b8';
              const x0 = ((j.lo - scaleMin) / span) * 100;
              const x1 = ((j.hi - scaleMin) / span) * 100;
              const live = liveJointValue(j.key);
              const livePct = live == null ? null : Math.max(0, Math.min(100, ((live - scaleMin) / span) * 100));
              return (
                <div key={j.key} className="flex items-center gap-1.5">
                  <span className={`w-14 shrink-0 text-[9px] font-semibold truncate ${sel ? 'text-sr-ink' : 'text-gray-400'}`}>
                    {j.label}
                  </span>
                  <div className="relative flex-1 h-3.5">
                    <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-0.5 rounded-full bg-gray-200" />
                    <div
                      className="absolute top-1/2 -translate-y-1/2 h-1.5 rounded-full"
                      style={{
                        left: `${x0}%`,
                        width: `${Math.max(1.5, x1 - x0)}%`,
                        backgroundColor: sel ? hex : '#cbd5e1',
                        opacity: sel ? 0.8 : 1,
                      }}
                    />
                    {livePct != null && (
                      <div
                        className="absolute top-1/2 w-2 h-2 rounded-full -translate-y-1/2 -translate-x-1/2 ring-1 ring-white"
                        style={{ left: `${livePct}%`, backgroundColor: hex }}
                        title={`${j.label} live ${Math.round(live!)}° (range ${Math.round(j.lo)}–${Math.round(j.hi)}°)`}
                      />
                    )}
                  </div>
                  <span className="w-14 shrink-0 text-right leading-tight">
                    {live != null && (
                      <span className="block text-[10px] font-bold" style={{ color: hex }}>
                        {Math.round(live)}°
                      </span>
                    )}
                    <span className="block text-[9px] font-medium text-gray-400">
                      {Math.round(j.lo)}–{Math.round(j.hi)}°
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <RepDetailTable kin={kin} selectedGroup={g} onRepClick={onRepClick} currentRepIndex={currentRepIndex} />
    </div>
  );
}

/* ---------- charts ---------- */

function TraceChart({
  series,
  series2 = null,
  bands,
  playhead,
  color,
  color2 = null,
  signed,
  unit,
  height = 92,
  activeIndex = -1,
  onBandClick,
}: {
  series: number[];
  series2?: number[] | null;
  bands: { start: number; end: number; slow: boolean }[];
  playhead: number;
  color: string;
  color2?: string | null;
  signed: boolean;
  unit: string;
  height?: number;
  activeIndex?: number;
  onBandClick?: ((index: number) => void) | null;
}) {
  const W = 300;
  const H = height;
  const padL = 30;
  const padB = 14;
  const padT = 6;
  const padR = 6;
  const iw = W - padL - padR;
  const ih = H - padT - padB;

  if (series.length < 2) return <div className="text-[10px] text-gray-400">Not enough data</div>;

  const dual = Array.isArray(series2) && series2.length >= 2;
  let lo = Math.min(...series);
  let hi = Math.max(...series);
  if (dual && series2) {
    lo = Math.min(lo, ...series2);
    hi = Math.max(hi, ...series2);
  }
  if (signed) {
    const m = Math.max(Math.abs(lo), Math.abs(hi));
    lo = -m;
    hi = m;
  }
  const range = hi - lo || 1;
  const y = (v: number) => padT + ih - ((v - lo) / range) * ih;
  const toPts = (arr: number[]) =>
    arr.map((v, i) => `${(padL + (i / (arr.length - 1)) * iw).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  const meanV = mean(series);
  const pts = toPts(series);
  const pts2 = dual && series2 ? toPts(series2) : null;
  const area = `${padL},${(padT + ih).toFixed(1)} ${pts} ${padL + iw},${(padT + ih).toFixed(1)}`;
  const phX = padL + Math.max(0, Math.min(1, playhead)) * iw;
  const clickable = typeof onBandClick === 'function';

  return (
    <svg className="w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: H }}>
      {bands.map((b, i) => {
        const active = i === activeIndex;
        const bw = Math.max(0, (b.end - b.start) * iw);
        return (
          <g key={i}>
            <rect
              x={padL + b.start * iw}
              y={padT}
              width={bw}
              height={ih}
              className={clickable ? 'cursor-pointer' : undefined}
              onClick={clickable ? () => onBandClick?.(i) : undefined}
              fill={
                active
                  ? 'rgba(37,99,235,0.20)'
                  : b.slow
                    ? 'rgba(245,158,11,0.10)'
                    : i % 2
                      ? 'rgba(0,0,0,0.03)'
                      : 'transparent'
              }
              stroke={active ? '#2563eb' : 'none'}
              strokeWidth={active ? 1 : 0}
            >
              {clickable && <title>{`Rep ${i + 1} — click to view`}</title>}
            </rect>
            {active && (
              <text
                x={padL + ((b.start + b.end) / 2) * iw}
                y={padT + 7}
                textAnchor="middle"
                fontSize="7"
                fontWeight="700"
                fill="#2563eb"
                pointerEvents="none"
              >
                R{i + 1}
              </text>
            )}
          </g>
        );
      })}
      {bands.map((b, i) => (
        <line
          key={`s${i}`}
          x1={padL + b.start * iw}
          x2={padL + b.start * iw}
          y1={padT}
          y2={padT + ih}
          stroke="rgba(0,0,0,0.08)"
          strokeWidth="0.5"
        />
      ))}
      {signed && <line x1={padL} x2={padL + iw} y1={y(0)} y2={y(0)} stroke="rgba(0,0,0,0.12)" strokeWidth="0.5" />}
      {!dual && (
        <line x1={padL} x2={padL + iw} y1={y(meanV)} y2={y(meanV)} stroke="#94a3b8" strokeWidth="0.6" strokeDasharray="4 3" />
      )}
      {!signed && !dual && <polygon points={area} fill={color} opacity="0.10" />}
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
      {dual && pts2 && (
        <polyline points={pts2} fill="none" stroke={color2 ?? color} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
      )}
      <text x={padL - 3} y={y(hi) + 3} textAnchor="end" fontSize="7" fill="#9ca3af">
        {Math.round(hi)}
        {unit}
      </text>
      <text x={padL - 3} y={y(lo)} textAnchor="end" fontSize="7" fill="#9ca3af">
        {Math.round(lo)}
      </text>
      <line x1={phX} x2={phX} y1={padT} y2={padT + ih} stroke="#111827" strokeWidth="1" />
    </svg>
  );
}

function EnvelopeChart({
  meanArr,
  sdArr,
  color,
  height = 80,
}: {
  meanArr: number[];
  sdArr: number[];
  color: string;
  height?: number;
}) {
  const W = 300;
  const H = height;
  const padL = 6;
  const padB = 12;
  const padT = 6;
  const padR = 6;
  const iw = W - padL - padR;
  const ih = H - padT - padB;
  const ups = meanArr.map((m, i) => m + sdArr[i]);
  const dns = meanArr.map((m, i) => m - sdArr[i]);
  const lo = Math.min(...dns);
  const hi = Math.max(...ups);
  const range = hi - lo || 1;
  const x = (i: number) => padL + (i / (meanArr.length - 1)) * iw;
  const y = (v: number) => padT + ih - ((v - lo) / range) * ih;
  const bandTop = ups.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const bandBot = dns
    .map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`)
    .reverse()
    .join(' ');
  const meanPts = meanArr.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  return (
    <svg className="w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: H }}>
      <polygon points={`${bandTop} ${bandBot}`} fill={color} opacity="0.18" />
      <polyline points={meanPts} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
      <text x={padL} y={H - 2} fontSize="7" fill="#9ca3af">
        0%
      </text>
      <text x={W - padR} y={H - 2} textAnchor="end" fontSize="7" fill="#9ca3af">
        100%
      </text>
    </svg>
  );
}

function LRChart({ lMean, rMean, height = 80 }: { lMean: number[]; rMean: number[]; height?: number }) {
  const W = 300;
  const H = height;
  const pad = 6;
  const iw = W - pad * 2;
  const ih = H - pad * 2;
  const all = [...lMean, ...rMean];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const range = hi - lo || 1;
  const x = (i: number) => pad + (i / (lMean.length - 1)) * iw;
  const y = (v: number) => pad + ih - ((v - lo) / range) * ih;
  const lp = lMean.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const rp = rMean.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const fill = `${lp} ${rMean
    .map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`)
    .reverse()
    .join(' ')}`;

  return (
    <svg className="w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: H }}>
      <polygon points={fill} fill="rgba(0,0,0,0.05)" />
      <polyline points={lp} fill="none" stroke={C.fast.hex} strokeWidth="1.6" strokeLinejoin="round" />
      <polyline points={rp} fill="none" stroke={C.slow.hex} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- root ---------- */

export default function KinematicsTab({
  reps,
  repDetails,
  angles,
  frameCount,
  fps,
  duration,
  currentFrame,
  onRepClick,
}: {
  reps: RepBoundary[];
  repDetails: RepDetail[];
  angles: AngleSeries | null;
  frameCount: number;
  fps: number;
  duration: number;
  currentFrame: number;
  onRepClick?: ((index: number) => void) | null;
}) {
  const [tab, setTab] = useState<0 | 1>(0);
  const [selectedName, setSelectedName] = useState<string | null>(null);

  const kin = useKinMetrics({ reps, repDetails, angles, fps });

  const currentRepIndex = useMemo(() => {
    if (!reps.length) return -1;
    return reps.findIndex((r) => currentFrame >= r.startFrame && currentFrame <= r.endFrame);
  }, [reps, currentFrame]);

  const selectedGroup = useMemo(() => {
    if (!kin || kin.groups.length === 0) return null;
    return kin.groups.find((g) => g.name === selectedName) ?? kin.groups[0];
  }, [kin, selectedName]);

  if (!kin || kin.reps.length === 0) {
    return (
      <div className="bg-sr-shelf rounded-lg p-3 border border-sr-line">
        <div className="flex items-center gap-1.5">
          <Ruler size={16} className="text-sr-primary" />
          <span className="text-xs font-extrabold text-sr-body tracking-wider">KINEMATICS</span>
        </div>
        <p className="text-[11px] text-gray-400 mt-2">
          Kinematics are derived once the avatar has posed the clip — give it a moment.
        </p>
      </div>
    );
  }

  let liveText: string | null = null;
  if (kin.hasAngles && selectedGroup) {
    const left = kin.angleSeries[selectedGroup.left] ?? [];
    const right = selectedGroup.right ? (kin.angleSeries[selectedGroup.right] ?? []) : [];
    const primaryKey =
      selectedGroup.bilateral && selectedGroup.right
        ? rom(left) >= rom(right)
          ? selectedGroup.left
          : selectedGroup.right
        : selectedGroup.left;
    const v = sampleAtPlayhead(kin.angleSeries[primaryKey], currentFrame, frameCount);
    if (v != null) liveText = `${selectedGroup.label} ${Math.round(v)}°`;
  }

  const durationSec = duration > 0 ? duration : frameCount > 0 && fps > 0 ? frameCount / fps : 0;

  return (
    <div className="bg-sr-shelf rounded-lg p-3 border border-sr-line space-y-3">
      <div className="flex items-center gap-1.5">
        <Ruler size={16} className="text-sr-primary" />
        <span className="text-xs font-extrabold text-sr-body tracking-wider">KINEMATICS</span>
        {liveText && <span className="ml-auto text-sm font-bold text-blue-600">{liveText}</span>}
      </div>

      <div className="flex gap-1.5">
        {(['Summary', 'Advanced'] as const).map((label, i) => {
          const active = tab === i;
          return (
            <button
              key={label}
              onClick={() => setTab(i as 0 | 1)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg border text-xs font-bold transition ${
                active
                  ? 'bg-blue-50 border-blue-300 text-blue-700'
                  : 'bg-white border-sr-line text-gray-400 hover:bg-sr-shelf'
              }`}
            >
              {i === 0 ? <FileText size={14} /> : <LineChart size={14} />}
              {label}
            </button>
          );
        })}
      </div>

      {tab === 0 ? (
        <SummaryView
          kin={kin}
          durationSec={durationSec}
          selectedGroup={selectedGroup}
          onRepClick={onRepClick}
          currentRepIndex={currentRepIndex}
        />
      ) : (
        <AdvancedView
          kin={kin}
          selectedGroup={selectedGroup}
          setSelectedGroup={(g) => setSelectedName(g.name)}
          clockFrames={frameCount}
          fps={fps}
          currentFrame={currentFrame}
          onRepClick={onRepClick}
          currentRepIndex={currentRepIndex}
        />
      )}

      {tab === 0 && kin.groups.length > 1 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {kin.groups.map((grp) => (
            <button
              key={grp.name}
              onClick={() => setSelectedName(grp.name)}
              className={`text-[11px] font-semibold px-2 py-1 rounded-md border transition ${
                selectedGroup && grp.name === selectedGroup.name
                  ? 'bg-sr-primary-soft border-sr-primary/40 text-sr-primary-hover'
                  : 'bg-white border-sr-line text-sr-muted hover:bg-sr-shelf'
              }`}
            >
              {grp.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
