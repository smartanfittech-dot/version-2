/**
 * Rep segmentation
 *
 * The portal receives rep boundaries and per-rep posture verdicts from the
 * backend (`repBoundaries` / `repDetails`). There is no backend here, so both
 * are derived from the clip itself:
 *
 *   boundaries — a rep is one valley-to-valley cycle of the joint that moves
 *                most through the clip (the elbow in a curl, the knee in a
 *                squat). Without the posed skeleton — on the sessions list —
 *                the same detector runs over the most-rotating bone's angle
 *                from its first frame, which is the same kind of 1-D cyclic
 *                signal read straight off the quaternions.
 *
 *   details    — each rep's constraint rows scored by frame risk, so form is
 *                the pipeline's own judgement rather than an estimate.
 */

import { quatAngleDeg, type AnimClip } from './parseAnim';
import { prettyPosture, type ConstraintFrame } from './constraints';
import type { AngleSeries, JointKey } from './kinematics';

export interface RepBoundary {
  startFrame: number;
  endFrame: number;
  peakFrame: number;
}

export type RepQuality = 'good' | 'moderate' | 'poor';

export interface RepDetail {
  index: number;
  /** 0-100 posture accuracy for the rep. */
  score: number;
  quality: RepQuality;
  /** Distinct failing checks seen inside the rep. */
  flags: string[];
  hasData: boolean;
}

/** Joints whose angle traces are cyclic enough to segment reps from. */
const REP_JOINTS: JointKey[] = [
  'elbowL', 'elbowR', 'kneeL', 'kneeR',
  'shoulderL', 'shoulderR', 'hipL', 'hipR',
];

const finite = (v: number) => Number.isFinite(v);

/** Forward/back-fill gaps so a briefly-missing bone doesn't split a rep. */
export function fillGaps(series: number[]): number[] {
  const out = series.slice();
  let last: number | null = null;
  for (let i = 0; i < out.length; i++) {
    if (!finite(out[i])) {
      if (last !== null) out[i] = last;
    } else {
      last = out[i];
    }
  }
  const first = out.find(finite);
  if (first === undefined) return [];
  for (let i = 0; i < out.length; i++) {
    if (!finite(out[i])) out[i] = first;
    else break;
  }
  return out.filter(finite);
}

/** Centred moving average — takes the jitter out before turning points are read. */
export function smooth(series: number[], window = 3): number[] {
  if (series.length < 3 || window < 2) return series.slice();
  const half = Math.floor(window / 2);
  return series.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let j = i - half; j <= i + half; j++) {
      if (j >= 0 && j < series.length) {
        sum += series[j];
        n++;
      }
    }
    return sum / n;
  });
}

/**
 * Valley-to-valley cycles of a 1-D signal. A turning point only counts when it
 * clears `prominence` (15% of the signal's range), so noise doesn't invent reps.
 * A signal with no clear cycle is reported as a single rep spanning the clip,
 * which is what a one-second clip usually is.
 */
export function detectReps(signal: number[], minSamples = 3): RepBoundary[] {
  const s = smooth(fillGaps(signal));
  const n = s.length;
  if (n < minSamples) return n > 1 ? [{ startFrame: 0, endFrame: n - 1, peakFrame: Math.floor(n / 2) }] : [];

  const lo = Math.min(...s);
  const hi = Math.max(...s);
  const range = hi - lo;
  const prominence = Math.max(3, range * 0.15);

  // Turning points, keeping only those that swing far enough from the last one.
  const turns: { index: number; value: number; kind: 'min' | 'max' }[] = [];
  let anchor = { index: 0, value: s[0] };
  let dir: 1 | -1 | 0 = 0;

  for (let i = 1; i < n; i++) {
    const delta = s[i] - anchor.value;
    if (dir === 0) {
      if (Math.abs(delta) >= prominence) {
        dir = delta > 0 ? 1 : -1;
        turns.push({ index: anchor.index, value: anchor.value, kind: dir === 1 ? 'min' : 'max' });
        anchor = { index: i, value: s[i] };
      } else if ((delta > 0 && s[i] < anchor.value) || (delta < 0 && s[i] > anchor.value)) {
        anchor = { index: i, value: s[i] };
      }
      continue;
    }
    if (dir === 1) {
      if (s[i] >= anchor.value) anchor = { index: i, value: s[i] };
      else if (anchor.value - s[i] >= prominence) {
        turns.push({ index: anchor.index, value: anchor.value, kind: 'max' });
        anchor = { index: i, value: s[i] };
        dir = -1;
      }
    } else {
      if (s[i] <= anchor.value) anchor = { index: i, value: s[i] };
      else if (s[i] - anchor.value >= prominence) {
        turns.push({ index: anchor.index, value: anchor.value, kind: 'min' });
        anchor = { index: i, value: s[i] };
        dir = 1;
      }
    }
  }
  turns.push({ index: anchor.index, value: anchor.value, kind: dir === 1 ? 'max' : 'min' });

  const valleys = turns.filter((t) => t.kind === 'min').map((t) => t.index);
  const peaks = turns.filter((t) => t.kind === 'max').map((t) => t.index);

  // Bracket the clip so a half-cycle at either end still belongs to a rep.
  if (valleys[0] !== 0) valleys.unshift(0);
  if (valleys[valleys.length - 1] !== n - 1) valleys.push(n - 1);

  const reps: RepBoundary[] = [];
  for (let i = 0; i < valleys.length - 1; i++) {
    const start = valleys[i];
    const end = valleys[i + 1];
    if (end - start < 2) continue;
    const peak = peaks.find((p) => p > start && p < end);
    reps.push({
      startFrame: start,
      endFrame: end,
      peakFrame: peak ?? Math.round((start + end) / 2),
    });
  }

  if (reps.length === 0) return [{ startFrame: 0, endFrame: n - 1, peakFrame: Math.floor(n / 2) }];
  return reps;
}

/** The joint carrying the most movement — the one reps are counted from. */
export function pickRepJoint(series: AngleSeries): JointKey | null {
  let best: JointKey | null = null;
  let bestRom = 0;
  for (const key of REP_JOINTS) {
    const values = fillGaps(series[key] || []);
    if (values.length < 3) continue;
    const rom = Math.max(...values) - Math.min(...values);
    if (rom > bestRom) {
      bestRom = rom;
      best = key;
    }
  }
  return best;
}

/** Rep boundaries from the posed avatar's angle series (Motion Replay). */
export function repsFromAngles(series: AngleSeries): RepBoundary[] {
  const joint = pickRepJoint(series);
  if (!joint) return [];
  return detectReps(series[joint] || []);
}

/**
 * The most-rotating bone's angle away from its first frame — a cyclic signal
 * read straight off the clip, for contexts with no posed skeleton.
 */
export function dominantBoneSignal(clip: AnimClip): number[] {
  if (clip.frames.length < 2) return [];
  let bestBone = 0;
  let bestSpan = -1;
  const spans: number[][] = [];

  for (let b = 0; b < clip.boneIndices.length; b++) {
    const first = clip.frames[0]?.[b];
    if (!first) continue;
    const trace = clip.frames.map((frame) => (frame[b] ? quatAngleDeg(first, frame[b]) : NaN));
    const clean = trace.filter(finite);
    if (clean.length < 3) continue;
    const span = Math.max(...clean) - Math.min(...clean);
    spans[b] = trace;
    if (span > bestSpan) {
      bestSpan = span;
      bestBone = b;
    }
  }
  return spans[bestBone] || [];
}

/** Rep boundaries straight from the clip, no avatar required (sessions list). */
export function repsFromClip(clip: AnimClip): RepBoundary[] {
  const signal = dominantBoneSignal(clip);
  if (signal.length < 3) return [];
  return detectReps(signal);
}

/* ---------- per-rep form ---------- */

/** Continuous severity of a risk level, as the portal scores it. */
const RISK_SEVERITY: Record<string, number> = { low: 0, moderate: 0.5, high: 1 };

/**
 * One rep's 0-100 posture accuracy, worst-dominated so a sustained bad stretch
 * tanks the score instead of averaging away (the portal's accuracyFromRisks).
 */
function accuracyFromRisks(risks: string[]): number {
  if (!risks.length) return 100;
  let worst = 0;
  let sum = 0;
  for (const r of risks) {
    const sev = RISK_SEVERITY[r] ?? 0;
    if (sev > worst) worst = sev;
    sum += sev;
  }
  const penalty = Math.max(0, Math.min(1, 0.6 * worst + 0.4 * (sum / risks.length)));
  return Math.round(100 * (1 - penalty));
}

/**
 * Posture quality for a rep: any high-risk frame makes it poor; otherwise half
 * or more moderate frames make it moderate (the portal's repPostureQuality).
 */
function repPostureQuality(risks: string[]): RepQuality {
  let frames = 0;
  let orange = 0;
  for (const r of risks) {
    if (r === 'high') return 'poor';
    if (r === 'moderate') orange++;
    frames++;
  }
  if (frames === 0) return 'good';
  return orange / frames >= 0.5 ? 'moderate' : 'good';
}

/**
 * Split the constraint rows across the reps and score each one. The analysis
 * timeline and the exported clip don't always have the same frame count (a clip
 * is a window of the analysed take), so rows are cut by rep *fraction* — the
 * same self-normalising trick the portal's kinematics uses.
 */
export function repDetailsFrom(frames: ConstraintFrame[], reps: RepBoundary[]): RepDetail[] {
  if (reps.length === 0) return [];

  const spans = reps.map((r) => Math.max(1, Math.abs(r.endFrame - r.startFrame)));
  const total = spans.reduce((a, b) => a + b, 0) || reps.length;
  const cuts: number[] = [0];
  let acc = 0;
  for (const span of spans) {
    acc += span;
    cuts.push(acc / total);
  }
  cuts[cuts.length - 1] = 1;

  return reps.map((_, i) => {
    const from = Math.floor(cuts[i] * frames.length);
    const to = Math.max(from + 1, Math.round(cuts[i + 1] * frames.length));
    const slice = frames.slice(from, to);

    if (slice.length === 0) {
      return { index: i + 1, score: 0, quality: 'good' as RepQuality, flags: [], hasData: false };
    }

    const risks = slice.map((f) => f.risk as string);
    const flags = [
      ...new Set(slice.flatMap((f) => f.incorrect.map((c) => prettyPosture(c.posture)))),
    ];

    return {
      index: i + 1,
      score: accuracyFromRisks(risks),
      quality: repPostureQuality(risks),
      flags,
      hasData: true,
    };
  });
}
