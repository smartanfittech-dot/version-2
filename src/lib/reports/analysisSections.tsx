/**
 * Analysis sections for the session PDF
 *
 * The same four sections `AnalysisPanel.tsx` shows in the live replay - At a
 * glance, Major check points, Repetitions, Line of action - redrawn as PDF
 * vector shapes from the identical `ClipAnalysis` fields. Nothing here is
 * recomputed differently from the panel; the math (dwell seconds, bounds,
 * tolerance bands) is copied from it so the two can't disagree.
 */

import React from 'react';
import { View, Text, Svg, Path, Line as PdfLine, Circle, Image, StyleSheet } from '@react-pdf/renderer';
import type { AnalysisDwell, AnalysisRange, AnalysisRep, ClipAnalysis } from '@/lib/sessions/analysis';
import { cardDraws, cardValueText, frameOf, unitOf, type ClipDisplay, type DisplayCard } from '@/lib/sessions/display';
import { approxTargetFor } from './frames';

const ACCENT = '#0e7490';
const WARN = '#ea580c';
const BAD = '#dc2626';
const OK = '#059669';
const MUTED = '#6B7572';
const INK = '#1A1F1E';
const LINE = '#E3E8E6';
const SHELF = '#F7F9F8';

const s = StyleSheet.create({
  section: { marginTop: 14 },
  sectionHead: { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: '#3F4745', marginBottom: 3 },
  sectionNote: { fontSize: 8, color: MUTED, marginBottom: 6 },
  card: { borderWidth: 1, borderColor: LINE, borderRadius: 6, padding: 8, marginBottom: 6, backgroundColor: '#fff' },
  cardTitle: { fontSize: 9, fontWeight: 700, color: MUTED, textTransform: 'uppercase', marginBottom: 4 },
  statRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  stat: { flex: 1, backgroundColor: SHELF, borderRadius: 4, padding: 6 },
  statLabel: { fontSize: 7.5, fontWeight: 700, textTransform: 'uppercase', color: '#9ca3af' },
  statValue: { fontSize: 12, fontWeight: 700, color: INK, marginTop: 1 },
  statNote: { fontSize: 7, color: '#9ca3af', marginTop: 1 },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});

const fmt = (v: number | undefined | null, unit = '', dp = 1) =>
  v === undefined || v === null || !Number.isFinite(v) ? '-' : `${v.toFixed(dp)}${unit}`;
const degOrUnit = (unit: string) => (unit === 'deg' ? '°' : unit);
const isHip = (name: string) => /hip/i.test(name);

type Pt = [number, number];

/** A filled area under evenly spaced values, in a 0-100x0-46 box - same shape `areaPath` draws in the live panel. */
function areaPath(values: number[], height = 46): string {
  const n = values.length;
  if (n < 2) return '';
  const max = Math.max(...values, 1e-6);
  const x = (i: number) => (i / (n - 1)) * 100;
  const y = (v: number) => height - (v / max) * height;
  const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  return `${line} L100,${height} L0,${height} Z`;
}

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

function boundsOf(sets: Pt[][], pad = 0.1) {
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

/** Seconds spent in the dwell bins at or beyond a value - identical to the panel's `secondsPast`. */
function secondsPast(dwell: AnalysisDwell, value: number, above: boolean): number {
  const lo = dwell.lo ?? 0;
  const width = dwell.width ?? 1;
  return dwell.secs.reduce((total, secs, i) => {
    const centre = lo + width * (i + 0.5);
    return (above ? centre >= value : centre <= value) ? total + secs : total;
  }, 0);
}

function Stat({ label, value, unit, note }: { label: string; value: string; unit?: string; note?: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={s.statValue}>
        {value}
        {unit ? ` ${unit}` : ''}
      </Text>
      {note ? <Text style={s.statNote}>{note}</Text> : null}
    </View>
  );
}

/**
 * "At a glance" - the pipeline's own headline readings for the whole clip.
 * Where `images` carries a capture for a reading (from the same best-effort
 * `approxTargetFor` match the live panel clicks to), it's shown beside the
 * number, marked "~approx" - never claimed as a pipeline-exact frame.
 */
export function AtAGlanceSection({
  analysis,
  reps = [],
  images = {},
}: {
  analysis: ClipAnalysis;
  reps?: AnalysisRep[];
  images?: Record<number, string | null>;
}) {
  const readings = analysis.report.readings ?? [];
  const shown = readings.filter((r) => !isHip(r.label)).slice(0, 4);
  if (!shown.length) return null;
  return (
    <View style={s.section}>
      <Text style={s.sectionHead}>At a glance</Text>
      <Text style={s.sectionNote}>
        The headline numbers for the whole clip - what the movement came to, before any protocol is applied.
      </Text>
      <View style={{ gap: 6 }}>
        {shown.map((r, i) => {
          const target = approxTargetFor(r, analysis, reps);
          const src = target ? images[i] : undefined;
          return (
            <View key={r.label} style={{ ...s.card, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 0 }}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={s.statLabel}>{r.label}</Text>
                  {target && <Text style={{ fontSize: 7, color: ACCENT, fontWeight: 700 }}>~approx</Text>}
                </View>
                <Text style={s.statValue}>
                  {fmt(r.value)}
                  {degOrUnit(r.unit)}
                </Text>
                {r.note ? <Text style={s.statNote}>{r.note}</Text> : null}
              </View>
              {target && <CardThumb src={src} />}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/**
 * A reading card's own thumbnail - the real frame tapping it shows in the
 * replay. Nothing shows at all when the capture didn't produce one: a
 * placeholder box or an error message reads as a broken report, when the
 * card's own numbers above it are complete and correct either way.
 */
function CardThumb({ src }: { src?: string | null }) {
  if (!src) return null;
  return (
    // eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf/renderer's Image, not an HTML img; it has no alt prop.
    <Image src={src} style={{ width: 90, height: 72, borderRadius: 4, objectFit: 'contain', backgroundColor: SHELF }} />
  );
}

/**
 * "Readings" - the patient app's own cards (display.npz), each paired with
 * the real frame tapping it shows on the figure in the live replay (the same
 * frame `cardCaptureFrame` points a capture at). A card that draws nothing
 * (`cardDraws` false) is not a button in the replay either, so it gets no
 * image here - only its number.
 */
export function DisplayCardsSection({
  display,
  frameCount,
  fps,
  images = {},
}: {
  display: ClipDisplay;
  frameCount: number;
  fps: number;
  images?: Record<number, string | null>;
}) {
  if (!display.cards.length) return null;
  const when = (row: number) => {
    const frame = frameOf(display, row, frameCount);
    return `frame ${frame + 1} · ${(frame / (fps || 1)).toFixed(1)}s`;
  };

  return (
    <View style={s.section}>
      <Text style={s.sectionHead}>Readings</Text>
      <Text style={s.sectionNote}>
        The numbers the patient&apos;s app shows. A card that plays on the figure in the replay is shown here with the
        frame it points to.
      </Text>
      <View style={{ gap: 6 }}>
        {display.cards.map((c: DisplayCard, k: number) => {
          const draws = cardDraws(c);
          const badge = !draws
            ? null
            : c.loop
              ? `rep window · ${(frameOf(display, c.playStart, frameCount) / (fps || 1)).toFixed(1)}-${(
                  frameOf(display, c.playEnd, frameCount) / (fps || 1)
                ).toFixed(1)}s`
              : when(c.frame);
          const src = images[k];

          return (
            <View key={k} style={{ ...s.card, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 0 }}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 8, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase' }}>{c.label}</Text>
                  {badge && <Text style={{ fontSize: 7, color: ACCENT, fontWeight: 700 }}>{badge}</Text>}
                </View>
                <Text style={{ fontSize: 13, fontWeight: 700, color: INK, marginTop: 2 }}>
                  {cardValueText(c)}
                  <Text style={{ fontSize: 8, fontWeight: 400, color: '#9ca3af' }}> {unitOf(c.unit)}</Text>
                </Text>
                {c.note ? <Text style={{ fontSize: 7, color: MUTED, marginTop: 2 }}>{c.note}</Text> : null}
              </View>
              {draws && <CardThumb src={src} />}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** One "Major check point" - the joint's dwell histogram, its score and how long it worked past the band it settled in. */
function CheckPointCard({ name, range }: { name: string; range: AnalysisRange }) {
  const dwell = range.dwell;
  if (!dwell?.secs?.length) return null;
  const unit = degOrUnit(range.unit);
  const lo = dwell.lo ?? range.min;
  const hi = dwell.hi ?? range.max;
  const mode = dwell.mode ?? lo;
  const score = range.score?.value;
  const edge = dwell.to ?? mode;
  const worksAbove = mode <= (lo + hi) / 2;

  return (
    <View style={s.card}>
      <Text style={s.cardTitle}>
        Time at each {name} {range.unit === 'deg' ? 'angle' : 'height'}
      </Text>
      <Text style={{ fontSize: 9, marginBottom: 4 }}>
        <Text style={{ fontWeight: 700 }}>{fmt(mode, unit)}</Text> held most · {fmt(dwell.peakSeconds, 's')} tallest bin
      </Text>
      <Svg width="100%" height={60} viewBox="0 0 100 46">
        <Path d={areaPath(dwell.secs, 46)} fill={ACCENT} fillOpacity={0.16} stroke={ACCENT} strokeWidth={0.8} />
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
        <Text style={{ fontSize: 7, color: '#9ca3af' }}>{fmt(lo, unit)}</Text>
        <Text style={{ fontSize: 7, color: '#9ca3af' }}>{fmt(dwell.total, 's')} of clip</Text>
        <Text style={{ fontSize: 7, color: '#9ca3af' }}>peak {fmt(hi, unit)}</Text>
      </View>

      {score !== undefined && (
        <View style={{ marginTop: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ fontSize: 8, fontWeight: 700, color: MUTED, textTransform: 'capitalize' }}>{name} score</Text>
            <Text style={{ fontSize: 9, fontWeight: 700, color: score >= 60 ? OK : score >= 35 ? WARN : BAD }}>
              {Math.round(score)}/100
            </Text>
          </View>
          <Text style={{ fontSize: 8, color: WARN, marginTop: 1 }}>
            Reached {fmt(hi, unit)}, worked at {fmt(mode, unit)}
          </Text>
        </View>
      )}

      <View style={s.statRow}>
        <Stat
          label={worksAbove ? `Time above ${fmt(edge, unit)}` : `Time below ${fmt(edge, unit)}`}
          value={fmt(secondsPast(dwell, edge, worksAbove))}
          unit="s"
        />
        <Stat label={`Time at ${fmt(mode, unit)}`} value={fmt(dwell.peakSeconds)} unit="s" />
      </View>
    </View>
  );
}

export function MajorCheckPointsSection({ analysis }: { analysis: ClipAnalysis }) {
  const ranges = analysis.report.ranges ?? {};
  const major = (analysis.report.jointPriority?.major ?? []).filter((k) => !isHip(k) && ranges[k]?.dwell);
  if (!major.length) return null;
  return (
    <View style={s.section}>
      <Text style={s.sectionHead}>Major check points</Text>
      <Text style={s.sectionNote}>
        The joints this exercise is judged by - where in each one&apos;s range the clip spent its time, and how that scores.
      </Text>
      {major.map((key) => (
        <CheckPointCard key={key} name={key} range={ranges[key]} />
      ))}
    </View>
  );
}

/** "Repetitions" - count, average peak/tempo, evenness, and the per-rep table. */
export function RepetitionsSection({ analysis, reps, fps }: { analysis: ClipAnalysis; reps: AnalysisRep[]; fps: number }) {
  if (!reps.length) return null;
  const ranges = analysis.report.ranges ?? {};
  const repInfo = analysis.report.reps;
  const signalKey =
    (analysis.report.jointPriority?.major ?? []).find((k) => !isHip(k) && ranges[k]?.trace) ??
    Object.keys(ranges).find((k) => !isHip(k));
  const unit = degOrUnit(repInfo?.unit ?? (signalKey && ranges[signalKey]?.unit) ?? '');
  const peaks = reps.map((r) => r.peak ?? r.value ?? 0).filter((v) => v > 0);
  const meanPeak = peaks.length ? peaks.reduce((a, b) => a + b, 0) / peaks.length : 0;
  const tempos = reps.map((r) => r.tempo ?? r.seconds ?? (r.end - r.start) / (fps || 1)).filter((v) => v > 0);
  const meanTempo = tempos.length ? tempos.reduce((a, b) => a + b, 0) / tempos.length : 0;
  const lowest = peaks.length ? Math.min(...peaks) : 0;
  const highest = peaks.length ? Math.max(...peaks) : 0;
  const evenness =
    peaks.length > 1 && meanPeak > 0 ? Math.max(0, Math.round((1 - (highest - lowest) / meanPeak) * 100)) : 100;

  return (
    <View style={s.section}>
      <Text style={s.sectionHead}>Repetitions (beta testing)</Text>
      <Text style={s.sectionNote}>Each repetition the engine counted.</Text>
      <View style={s.card}>
        <Text style={{ fontSize: 10 }}>
          <Text style={{ fontWeight: 700 }}>{reps.length}</Text> counted
        </Text>
        <View style={s.statRow}>
          <Stat label="Average peak" value={fmt(meanPeak)} unit={unit} note={`highest point each of ${reps.length} reps reached`} />
          <Stat label="Average time per rep" value={fmt(meanTempo)} unit="s" note="lift-off to back down" />
        </View>
        <View style={s.statRow}>
          <Stat
            label="Peak height evenness"
            value={`${evenness}`}
            unit="%"
            note={`100% is every rep the same height · here ${fmt(lowest)} to ${fmt(highest, unit)}`}
          />
        </View>

        <View style={{ marginTop: 6, borderWidth: 1, borderColor: LINE, borderRadius: 4 }}>
          <View style={{ flexDirection: 'row', backgroundColor: SHELF }}>
            {['#', 'Start', 'Highest', 'Up', 'Down'].map((h) => (
              <Text key={h} style={{ flex: 1, fontSize: 7.5, fontWeight: 700, color: '#9ca3af', padding: 4, textTransform: 'uppercase' }}>
                {h}
              </Text>
            ))}
          </View>
          {reps.map((r, i) => (
            <View key={r.index ?? i} style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: LINE }}>
              <Text style={{ flex: 1, fontSize: 8, padding: 4 }}>{r.index ?? i + 1}</Text>
              <Text style={{ flex: 1, fontSize: 8, padding: 4 }}>{fmt(r.start / (fps || 1), 's')}</Text>
              <Text style={{ flex: 1, fontSize: 8, padding: 4, color: WARN, fontWeight: 700 }}>{fmt(r.peak ?? r.value, unit)}</Text>
              <Text style={{ flex: 1, fontSize: 8, padding: 4 }}>{fmt(r.upSeconds, 's')}</Text>
              <Text style={{ flex: 1, fontSize: 8, padding: 4 }}>{fmt(r.downSeconds, 's')}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

export type HeelSide = NonNullable<ClipAnalysis['report']['heelSide']> & {
  trace?: { knee?: Pt[]; heel?: Pt[]; dev?: number[]; lat?: number[]; raise?: number[]; judged?: number[] };
  ideal?: { points?: Pt[]; min?: Pt; max?: Pt; minDeg?: number; maxDeg?: number };
  tolCm?: number;
  topCm?: number;
  peakRaiseDeg?: number;
};

/**
 * "Line of action" - the heel's real trail against the ideal path and its
 * tolerance band, with the clip's actual highest and lowest lift marked -
 * a real chart in place of a 3D snapshot, since a PDF download has no live
 * canvas to photograph (see `MotionReplayModal.captureStage`, browser-only).
 */
export function LineOfActionSection({ heelSide }: { heelSide: HeelSide | undefined }) {
  const heel = heelSide?.trace?.heel ?? [];
  const ideal = heelSide?.ideal?.points ?? [];
  const dev = heelSide?.trace?.dev ?? [];
  const tol = heelSide?.tolCm ?? 0;
  if (!heel.length) return null;

  const band = tol ? toleranceBand(ideal.length > 1 ? ideal : heel, tol) : [];
  const bounds = boundsOf([ideal.length > 1 ? ideal : heel, heel, band.length ? band : heel], 0.12);
  const place = (p: Pt) => {
    const sx = 100 / (bounds.x1 - bounds.x0 || 1);
    const sy = 100 / (bounds.y1 - bounds.y0 || 1);
    return { x: (p[0] - bounds.x0) * sx, y: 100 - (p[1] - bounds.y0) * sy };
  };

  // The real peak (highest lift) and lowest point the heel actually reached in this clip.
  let peakIdx = 0;
  let lowIdx = 0;
  for (let i = 1; i < heel.length; i++) {
    if (heel[i][1] > heel[peakIdx][1]) peakIdx = i;
    if (heel[i][1] < heel[lowIdx][1]) lowIdx = i;
  }
  const peak = place(heel[peakIdx]);
  const low = place(heel[lowIdx]);

  return (
    <View style={s.section}>
      <Text style={s.sectionHead}>Line of action</Text>
      <Text style={s.sectionNote}>
        Where the limb actually travelled, on the patient&apos;s own axes rather than the camera&apos;s. The shaded band is
        the corridor it should stay in; the two markers are this clip&apos;s actual highest and lowest points.
      </Text>
      <View style={s.card}>
        <Svg width="100%" height={170} viewBox="0 0 100 100">
          {band.length > 0 && <Path d={`${fitPath(band, bounds)} Z`} fill="#9ca3af" fillOpacity={0.16} />}
          {ideal.length > 1 && <Path d={fitPath(ideal, bounds)} fill="none" stroke="#6b7280" strokeWidth={1} strokeDasharray="3 2" />}
          {heel.map((p, i) => {
            if (i === 0) return null;
            const a = place(heel[i - 1]);
            const b = place(p);
            const off = Math.abs(dev[i] ?? 0);
            const stroke = off >= tol && tol ? BAD : off >= tol * 0.7 && tol ? WARN : ACCENT;
            return <PdfLine key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={stroke} strokeWidth={1.2} />;
          })}
          <Circle cx={peak.x} cy={peak.y} r={2.4} fill={OK} stroke="#fff" strokeWidth={0.8} />
          <Circle cx={low.x} cy={low.y} r={2.4} fill={MUTED} stroke="#fff" strokeWidth={0.8} />
        </Svg>
        <View style={s.statRow}>
          <Stat
            label="Highest point"
            value={fmt(heel[peakIdx][1])}
            unit="cm"
            note={`frame ${peakIdx}${heelSide?.topCm != null ? ` · clip top ${fmt(heelSide.topCm)}cm` : ''}`}
          />
          <Stat label="Lowest point" value={fmt(heel[lowIdx][1])} unit="cm" note={`frame ${lowIdx}`} />
        </View>
      </View>
    </View>
  );
}

/**
 * Real 3D snapshots of one exercise's peak, lowest and riskiest frame, from
 * `captureStageSnapshots`. A capture that didn't produce one is simply
 * absent - the report shows only pictures it actually has.
 */
export interface SessionExerciseImages {
  peak?: string | null;
  low?: string | null;
  risk?: string | null;
  /** One capture per `display.cards` index that draws something - the same frame tapping the card shows in the replay. */
  cards?: Record<number, string | null>;
  /** One capture per "At a glance" reading index with an `approxTargetFor` match - fallback-path clips with no display.npz cards. */
  readings?: Record<number, string | null>;
}

function CapturedMomentTile({ label, src }: { label: string; src?: string | null }) {
  return (
    <View style={{ flex: 1 }}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf/renderer's Image, not an HTML img; it has no alt prop. */}
      <Image src={src!} style={{ width: '100%', height: 130, borderRadius: 6, objectFit: 'contain', backgroundColor: SHELF }} />
      <Text style={{ fontSize: 7.5, color: MUTED, marginTop: 3, textAlign: 'center' }}>{label}</Text>
    </View>
  );
}

/**
 * The exercise's captured frames - a real photo only. A moment the capture
 * couldn't get (no canvas, a blank frame) is left out entirely rather than
 * shown as a broken box: the card's own numbers above are complete either
 * way, and a placeholder reads as a broken report, not a missing picture.
 */
export function CapturedMoments({ images }: { images: SessionExerciseImages | undefined }) {
  const tiles = [
    { label: 'Peak (highest lift)', src: images?.peak },
    { label: 'Lowest point', src: images?.low },
    { label: 'Riskiest moment (worst form score)', src: images?.risk },
  ].filter((t): t is { label: string; src: string } => !!t.src);
  if (!tiles.length) return null;

  return (
    <View style={{ marginTop: 14 }}>
      <Text style={s.sectionHead}>Captured at these moments</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {tiles.map((t) => (
          <CapturedMomentTile key={t.label} label={t.label} src={t.src} />
        ))}
      </View>
    </View>
  );
}
