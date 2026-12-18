/**
 * The frames worth a picture in the session PDF: the clip's actual peak
 * (highest lift), its lowest point, and its riskiest moment (the frame the
 * pipeline's own frame-by-frame form score rated worst). Shared between the
 * vector "line of action" chart and the real 3D snapshot capture, so both
 * point at the same frames.
 */

import type { AnalysisReading, AnalysisRep, ClipAnalysis } from '@/lib/sessions/analysis';
import { cardDraws, frameOf, type ClipDisplay, type DisplayCard } from '@/lib/sessions/display';

export function peakLowFrames(heel: [number, number][]): { peak: number; low: number } | null {
  if (!heel.length) return null;
  let peak = 0;
  let low = 0;
  for (let i = 1; i < heel.length; i++) {
    if (heel[i][1] > heel[peak][1]) peak = i;
    if (heel[i][1] < heel[low][1]) low = i;
  }
  return { peak, low };
}

/**
 * The replay frame a reading card actually shows when tapped: the frame its
 * number was read on, or - for a loop card (e.g. "Longest hold") - the
 * midpoint of the rep it plays, the same window the live replay loops.
 * `null` for a card that draws nothing (not clickable in the replay either).
 */
export function cardCaptureFrame(c: DisplayCard, display: ClipDisplay, frameCount: number): number | null {
  if (!cardDraws(c)) return null;
  if (!c.loop) return frameOf(display, c.frame, frameCount);
  const start = frameOf(display, c.playStart, frameCount);
  const end = frameOf(display, c.playEnd, frameCount);
  return Math.round((start + end) / 2);
}

/** The frame with the lowest per-frame form score - the clip's biggest fault, if the pipeline scored one. */
export function riskiestFrame(analysis: ClipAnalysis | null): number | null {
  const scores = analysis?.timeline?.form_score;
  if (!scores?.length) return null;
  let worst = 0;
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] < scores[worst]) worst = i;
  }
  return worst;
}

export interface ApproxTarget {
  frame: number;
  /** A rep-ish reading loops its window instead of pausing on one frame. */
  loop?: { start: number; end: number };
}

/**
 * Best-effort guess at where an "At a glance" headline reading happened -
 * these carry no pipeline frame pointer (unlike a `display.npz` reading
 * card), so this is a text match against the label: a joint name against
 * `ranges` (the same kind of label regex the live panel already uses for
 * `isHip` and `withKneeAsShown`), picking that range's highest or lowest
 * frame by the reading's own wording; failing that, "hold"/"tempo"/"rep"
 * against the set's best-scoring rep. Never exact - shown as "~approx"
 * wherever it's used, live or in the PDF.
 */
export function approxTargetFor(reading: AnalysisReading, analysis: ClipAnalysis, reps: AnalysisRep[]): ApproxTarget | null {
  const label = reading.label.toLowerCase();
  const ranges = analysis.report.ranges ?? {};

  const rangeKey = Object.keys(ranges).find(
    (k) => k.length > 2 && new RegExp(`\\b${k}\\b`, 'i').test(reading.label) && (ranges[k].trace?.length ?? 0) > 1
  );
  if (rangeKey) {
    const trace = ranges[rangeKey].trace!;
    const wantsLow = /\b(low(est)?|least|minimum|shortest|smallest)\b/.test(label);
    let best = 0;
    for (let i = 1; i < trace.length; i++) {
      if (!Number.isFinite(trace[i])) continue;
      if (wantsLow ? trace[i] < trace[best] : trace[i] > trace[best]) best = i;
    }
    return { frame: best };
  }

  if (/\b(hold|tempo|rep)\b/.test(label) && reps.length) {
    const wantsLongest = /\b(hold|longest)\b/.test(label);
    const best = reps.reduce((a, b) => {
      const av = wantsLongest ? (a.value ?? 0) : (a.pct ?? 0);
      const bv = wantsLongest ? (b.value ?? 0) : (b.pct ?? 0);
      return bv > av ? b : a;
    });
    return { frame: best.peakFrame ?? best.start, loop: { start: best.start, end: best.end } };
  }

  return null;
}
