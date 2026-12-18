/**
 * Clip analysis
 *
 * The pipeline writes a full analysis beside every clip it models:
 *
 *   gym_sessions/{uid}/{sessionId}/output/{clip}_analysis/analysis.json
 *   …/{clip}_analysis/graphs/*.csv
 *
 * That is the portal's kinematics: form score per frame, the posture checks
 * with their limits, the reps with hold/height/tempo scores, the joint ranges
 * and the heel path against the pipeline's ideal one. Everything shown in the
 * replay's analysis panel comes from here rather than being re-derived in the
 * browser — the patient app reads the same numbers, so the two agree.
 *
 * `analysis.json` runs to ~900 KB, almost all of it per-frame detail and the
 * gauge geometry. /api/sessions/analysis drops both and sends the per-frame
 * series from `graphs/timeline.csv` instead, which is the same data an
 * eightieth of the size.
 */

/** One posture check at one moment, or rolled up over the clip. */
export interface AnalysisCheck {
  key: string;
  group: string;
  /** need = the movement itself, good = form, extra = refinement. */
  tier: string;
  violated_frames: number;
  total_frames: number;
  worst: number;
  unit: string;
  limit: string;
  message: string;
  violation_pct: number;
}

export interface AnalysisSummary {
  frame_count: number;
  mean_score: number;
  min_score: number;
  clean_frames: number;
  constraints: AnalysisCheck[];
  metrics: Record<string, number | string | boolean>;
}

export interface AnalysisRep {
  index: number;
  start: number;
  end: number;
  peakFrame: number;
  /** The rep's headline measure — held seconds for a hold exercise. */
  value: number;
  complete: boolean;
  holdStart?: number;
  holdEnd?: number;
  height?: number;
  peak?: number;
  tempo?: number;
  /** 0-100 overall, and its parts, each against the best rep in the set. */
  pct?: number;
  scores?: { hold?: number; height?: number; tempo?: number };
  holdPct?: number;
  heightPct?: number;
  /** Seconds up and back down, from the rep cycles. */
  upSeconds?: number;
  downSeconds?: number;
  seconds?: number;
}

export interface AnalysisRepPart {
  key: string;
  label: string;
  unit: string;
  top: number;
  topIndex: number;
  weight: number;
  what: string;
  how: string;
  lowerIsBetter?: boolean;
}

export interface AnalysisReading {
  label: string;
  value: number;
  unit: string;
  note: string;
  region: string;
}

/**
 * Where in a joint's range the clip spent its time: one bin per slice of the
 * range, with the seconds spent in each, and the band it settled in.
 */
export interface AnalysisDwell {
  /** Share of the busiest bin, 0-1. */
  bins: number[];
  /** Seconds spent in each bin. */
  secs: number[];
  frames: number[];
  /** The range the bins span. */
  lo?: number;
  hi?: number;
  width?: number;
  /** The value held longest, and for how long. */
  mode?: number;
  peakSeconds?: number;
  /** Seconds across every bin. */
  total?: number;
  /** The band it settled in, and the time spent there. */
  from?: number;
  to?: number;
  seconds?: number;
  pct?: number;
}

export interface AnalysisRange {
  min: number;
  max: number;
  span: number;
  unit: string;
  scale: number;
  metric: string;
  dwell?: AnalysisDwell;
  /** The joint's value per frame, for the playhead readout. */
  trace?: number[];
  /** How this joint's use of its range scores, 0-100. Major joints only. */
  score?: { value?: number; median?: number; peak?: number; style?: string };
}

/** A two-dimensional trace, in centimetres, as the pipeline plots it. */
export type AnalysisTrace = [number, number][];

export interface AnalysisReport {
  exercise?: string;
  workingSide?: string;
  clipSeconds?: number;
  repHealth?: {
    mode: string;
    unit: string;
    count: number;
    best: number;
    bestIndex: number;
    mean: number;
    topHeight?: number;
    heightUnit?: string;
    reps: AnalysisRep[];
    parts?: AnalysisRepPart[];
    /** The set's average score, 0-100. */
    meanPct?: number;
    weights?: Record<string, number>;
  };
  readings?: AnalysisReading[];
  ranges?: Record<string, AnalysisRange>;
  heelSide?: {
    view: string;
    label: string;
    unit: string;
    side: string;
    trace?: Record<string, AnalysisTrace>;
    ideal?: { points?: AnalysisTrace } | AnalysisTrace;
  };
  reps?: { label: string; unit: string; count: number; completed: number; cycles: AnalysisRep[] };
  hold?: {
    target: number;
    best: number;
    attempts: number;
    timeUnderTension: number;
    meanAttempt: number;
    episodes: { rep: number; start: number; end: number; seconds: number; mean: number }[];
  };
  jointPriority?: { major: string[]; minor: string[] };
  [key: string]: unknown;
}

/** Per-frame series, from graphs/timeline.csv. One entry per frame. */
export interface AnalysisTimeline {
  frame: number[];
  time_s: number[];
  form_score: number[];
  [column: string]: number[];
}

export interface ClipAnalysis {
  exercise: string;
  fps: number;
  frameCount: number;
  summary: AnalysisSummary | null;
  report: AnalysisReport;
  thresholds: Record<string, number>;
  timeline: AnalysisTimeline | null;
  /**
   * True when the pipeline saved the knee series (`knee_deg`, the knee range)
   * as bend, which newer clips mark on `analysis.json`'s knee gauge. Older
   * clips saved them as θ. See `withKneeAsShown`.
   */
  kneeSavedAsBend?: boolean;
}

// `v` changes when the response's shape does, so a browser never pairs a new
// page with a day-old cached answer (it is cached for a day; see the route).
export const analysisUrl = (animPath: string) =>
  `/api/sessions/analysis?path=${encodeURIComponent(animPath)}&v=2`;

/** The analysis folder the pipeline writes beside a clip. */
export function analysisBase(animPath: string): string {
  return `${animPath.replace(/\.anim\.bin(\.br)?$/, '')}_analysis/`;
}

const cache = new Map<string, Promise<ClipAnalysis | null>>();

/**
 * Fetch a clip's analysis, or null when the pipeline wrote none — clips
 * modelled before the analysis pass existed have only the animation.
 */
export function loadClipAnalysis(animPath: string): Promise<ClipAnalysis | null> {
  const cached = cache.get(animPath);
  if (cached) return cached;

  const task = (async (): Promise<ClipAnalysis | null> => {
    try {
      const res = await fetch(analysisUrl(animPath));
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as ClipAnalysis;
    } catch (err) {
      console.warn(`[sessions] analysis for ${animPath} failed to load`, err);
      return null;
    }
  })();

  cache.set(animPath, task);
  return task;
}

/* ---------- reading helpers ---------- */

/**
 * The reps the pipeline scored, one entry each.
 *
 * `repHealth` carries the scores and `reps.cycles` the tempo of the same reps,
 * so they are merged on the rep's index rather than made the caller's problem.
 */
export function analysisReps(analysis: ClipAnalysis | null): AnalysisRep[] {
  const scored = analysis?.report.repHealth?.reps ?? [];
  const cycles = analysis?.report.reps?.cycles ?? [];
  if (!scored.length) return cycles;
  const byIndex = new Map(cycles.map((c) => [c.index, c]));
  return scored.map((r) => ({ ...byIndex.get(r.index), ...r }));
}

/** Checks worth showing: violated at all, worst first. */
export function violatedChecks(analysis: ClipAnalysis | null): AnalysisCheck[] {
  return (analysis?.summary?.constraints ?? [])
    .filter((c) => c.violated_frames > 0)
    .sort((a, b) => b.violation_pct - a.violation_pct);
}

/** A per-frame column, e.g. `knee_deg` or `form_score`. */
export function timelineSeries(analysis: ClipAnalysis | null, column: string): number[] {
  return analysis?.timeline?.[column] ?? [];
}

/* ---------- knee angles as shown ---------- */

/**
 * How the knee angle reads (joint-gauge/JOINT_GAUGE.md). Standing and lying
 * exercises read it as bend, 180 − θ, so a straight leg is 0° and the number
 * grows as the knee bends. Sitting exercises read θ, the angle at the knee.
 *
 * `position` is the one recorded for the exercise, empty when none was; then
 * the exercise's name decides, since a rig-based guess would call every seated
 * or lying clip sitting.
 */
export function kneeReadsAsBend(position: string, exerciseName: string): boolean {
  if (position) return position !== 'sitting';
  return !/\b(sitting|seated|sit)\b/i.test(exerciseName);
}

/** Timeline columns that carry a knee angle and are always saved as θ. */
const KNEE_THETA_COLUMNS = ['metric_kneeAngle', 'metric_deepestKnee', 'metric_otherKnee'];

const flip = (v: number) => (Number.isFinite(v) ? Math.round((180 - v) * 10) / 10 : v);

function flipRange(range: AnalysisRange): AnalysisRange {
  const d = range.dwell;
  return {
    ...range,
    min: flip(range.max),
    max: flip(range.min),
    trace: range.trace?.map(flip),
    dwell: d && {
      ...d,
      // Flipping reverses the axis, so the bins run the other way.
      bins: [...d.bins].reverse(),
      secs: [...d.secs].reverse(),
      frames: [...d.frames].reverse(),
      lo: d.hi === undefined ? undefined : flip(d.hi),
      hi: d.lo === undefined ? undefined : flip(d.lo),
      mode: d.mode === undefined ? undefined : flip(d.mode),
      from: d.to === undefined ? undefined : flip(d.to),
      to: d.from === undefined ? undefined : flip(d.from),
    },
  };
}

/**
 * Newer clips save some knee readings already as bend ("Max knee bend",
 * "0° is straight"); flipping those again would report the least bend as 180 − the most.
 */
function readingIsBend(r: AnalysisReading): boolean {
  return /\bbend\b/i.test(r.label) || /\b0° is straight/i.test(r.note ?? '');
}

/** A θ reading's label in bend: θ's highest is the least bent, and so on. */
function bendLabel(label: string): string {
  if (/highest|max/i.test(label)) return 'Least knee bend';
  if (/min|lowest|most bent/i.test(label)) return 'Most knee bend';
  return label.replace(/knee angle/i, 'knee bend');
}

/**
 * The analysis with every knee angle in the form the page shows, so the
 * figure, the panel and the metrics agree. The numbers are still the ones the
 * pipeline saved, only turned into 180 − θ where the exercise reads as bend.
 */
export function withKneeAsShown(analysis: ClipAnalysis | null, bend: boolean): ClipAnalysis | null {
  if (!analysis) return null;
  // knee_deg and the knee range are saved in either form; the metric_ columns
  // are θ on every clip so far, readings are θ unless they say bend (see readingIsBend).
  const flipSeries = bend !== !!analysis.kneeSavedAsBend;
  if (!bend && !flipSeries) return analysis;

  const timeline = analysis.timeline && { ...analysis.timeline };
  if (timeline) {
    if (flipSeries && timeline.knee_deg) timeline.knee_deg = timeline.knee_deg.map(flip);
    if (bend) for (const col of KNEE_THETA_COLUMNS) if (timeline[col]) timeline[col] = timeline[col].map(flip);
  }

  const report = { ...analysis.report };
  if (flipSeries && report.ranges?.knee) report.ranges = { ...report.ranges, knee: flipRange(report.ranges.knee) };
  if (bend && report.readings) {
    report.readings = report.readings.map((r) =>
      !/knee/i.test(r.label) || r.unit !== 'deg'
        ? r
        : readingIsBend(r)
          ? { ...r, label: r.label.replace(/^max(imum)? knee bend$/i, 'Most knee bend') }
          : { ...r, label: bendLabel(r.label), value: flip(r.value) }
    );
  }

  return { ...analysis, timeline, report, kneeSavedAsBend: bend };
}

/* ---------- knee gauge ---------- */


/**
 * The knee angle the 3D figure labels, one value per frame, as the backend
 * saved it (see joint-gauge/JOINT_GAUGE.md): the browser never measures it.
 * Takes the analysis from `withKneeAsShown`, so `knee_deg` is already in the
 * form the page shows.
 */
export interface KneeGauge {
  /** The working leg, which the pipeline measured. */
  side: 'l' | 'r';
  /** Bend reads 0° for a straight leg; otherwise θ, 180° straight. */
  bend: boolean;
  /** Shown degrees per frame; NaN where nothing was saved. */
  degrees: number[];
}

export function kneeGaugeOf(analysis: ClipAnalysis | null, bend: boolean): KneeGauge | null {
  const working = String(analysis?.report.workingSide ?? '').toLowerCase();
  if (working !== 'left' && working !== 'right') return null;
  const degrees = analysis?.timeline?.knee_deg;
  if (!degrees?.length) return null;
  return { side: working === 'left' ? 'l' : 'r', bend, degrees };
}
