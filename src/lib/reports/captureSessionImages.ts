/**
 * Captures the real 3D images for every exercise in a session that has
 * recorded motion - peak/lowest/riskiest frame, plus one per reading card
 * (display.npz) that draws something on the figure - shared by the
 * single-session PDF and the multi-day patient report, so a session's
 * pictures are the same no matter which download produced them.
 *
 * Every still also carries the angle gauge for that exact frame - the
 * reading card's own gauge where there is one, else the knee's angle at
 * that frame - so the picture shows the angle a reading is actually about,
 * not just a bare pose.
 */

import type { Session } from '@/lib/sessions/model';
import { analysisReps, kneeGaugeOf, kneeReadsAsBend, withKneeAsShown } from '@/lib/sessions/analysis';
import { cardGauge, type FigureGauge, type GaugeFrame } from '@/lib/sessions/display';
import { approxTargetFor, cardCaptureFrame, peakLowFrames, riskiestFrame } from './frames';
import type { SessionExerciseImages } from './analysisSections';
import type { StageCaptureRequest } from '@/components/reports/StageSnapshotCapture';

type Target = { type: 'peak' } | { type: 'low' } | { type: 'risk' } | { type: 'card'; index: number } | { type: 'reading'; index: number };

/** A gauge that shows the knee's angle at exactly `frame` - whether or not that frame is a rep's peak. */
function kneeGaugeAtFrame(
  knee: { side: 'l' | 'r'; bend: boolean; degrees: number[] } | null,
  frame: number
): FigureGauge | null {
  if (!knee) return null;
  const deg = knee.degrees[frame];
  if (!Number.isFinite(deg)) return null;
  const frames: (GaugeFrame | null)[] = knee.degrees.map(() => null);
  frames[frame] = {
    joint: knee.side === 'l' ? 'kneeL' : 'kneeR',
    arc: true,
    caption: 'knee',
    value: String(Math.round(deg)),
    unit: '°',
    sub: '',
  };
  return { bend: knee.bend, title: '', frames, lines: [], trail: null };
}

export async function captureSessionImages(
  session: Session,
  captureStageSnapshots: (typeof import('@/components/reports/StageSnapshotCapture'))['captureStageSnapshots']
): Promise<Record<string, SessionExerciseImages>> {
  const images: Record<string, SessionExerciseImages> = {};

  for (const ex of session.exercises) {
    const facts = ex.facts;
    if (!facts) continue;

    const byFrame = new Map<number, Target[]>();
    const add = (frame: number, target: Target) => byFrame.set(frame, [...(byFrame.get(frame) ?? []), target]);

    const heel = (facts.analysis?.report.heelSide?.trace?.heel ?? []) as [number, number][];
    const pl = peakLowFrames(heel);
    if (pl) {
      add(pl.peak, { type: 'peak' });
      add(pl.low, { type: 'low' });
    }
    const risk = riskiestFrame(facts.analysis);
    if (risk != null) add(risk, { type: 'risk' });

    // Needed either way - the per-card gauge and the knee-angle fallback both read off it.
    const bend = facts.analysis ? kneeReadsAsBend(ex.position, facts.analysis.report.exercise || ex.name) : false;
    const analysis = withKneeAsShown(facts.analysis, bend);
    const kneeGauge = kneeGaugeOf(analysis, bend);

    const display = facts.display;
    if (display && display.cards.length > 0) {
      display.cards.forEach((c, index) => {
        const frame = cardCaptureFrame(c, display, facts.clip.frameCount);
        if (frame != null) add(frame, { type: 'card', index });
      });
    } else if (analysis) {
      // The fallback "At a glance" path (no display.npz) - same best-effort match the live panel clicks to.
      const reps = analysisReps(analysis);
      const readings = (analysis.report.readings ?? []).filter((r) => !/hip/i.test(r.label)).slice(0, 4);
      readings.forEach((r, index) => {
        const target = approxTargetFor(r, analysis, reps);
        if (target) add(target.frame, { type: 'reading', index });
      });
    }

    if (!byFrame.size) continue;

    const frames = [...byFrame.keys()];
    const requests: StageCaptureRequest[] = frames.map((f) => {
      // A reading card's own gauge, read at this frame, where one exists; else the knee's angle here.
      const cardTarget = (byFrame.get(f) ?? []).find((t): t is { type: 'card'; index: number } => t.type === 'card');
      const gauge =
        cardTarget && display
          ? (cardGauge(display, display.cards[cardTarget.index], facts.clip.frameCount, facts.reps) ?? kneeGaugeAtFrame(kneeGauge, f))
          : kneeGaugeAtFrame(kneeGauge, f);
      return { frame: f, gauge };
    });
    const shots = await captureStageSnapshots(facts, requests);
    const img: SessionExerciseImages = {};
    frames.forEach((f, i) => {
      const dataUrl = shots[i].dataUrl;
      for (const target of byFrame.get(f) ?? []) {
        if (target.type === 'peak') img.peak = dataUrl;
        else if (target.type === 'low') img.low = dataUrl;
        else if (target.type === 'risk') img.risk = dataUrl;
        else if (target.type === 'card') img.cards = { ...img.cards, [target.index]: dataUrl };
        else img.readings = { ...img.readings, [target.index]: dataUrl };
      }
    });
    images[ex.id] = img;
  }

  return images;
}
