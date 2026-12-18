/**
 * Session model
 *
 * The Sessions "Review & Audit" view lists one row per recorded session and
 * compares what was prescribed against what was performed:
 *
 *   prescribed — the session's plan, its day's rehab program, or the exercise
 *                catalogue's default (resolved server-side, see records.ts).
 *   performed  — the pipeline's own analysis of each take where it wrote one
 *                (reps, scores, posture checks; see analysis.ts), falling back
 *                to reps segmented from the clip's motion for older takes.
 *
 * Clips come in the rig the capture pipeline chose by posture: SMPL-X for
 * standing exercises, MHR for seated and lying ones. Both ship joint positions,
 * which is what reps and kinematics are read from.
 *
 * The roll-up math is the portal's (`exStats` / `aggregate` / `derive`), with
 * gym→clinic, batch→program, coach→physiotherapist, athlete→patient.
 */

import type { FormAnalysis } from '@/lib/anim/constraints';
import type { RepBoundary } from '@/lib/anim/reps';
import type { AngleSeries } from '@/lib/anim/kinematics';
import { angleSeries, repsFromSeries } from '@/lib/anim/jointClip';
import { MHR_MAP, parseMhrClip, type MhrClip } from '@/lib/anim/mhr/mhrClip';
import { SMPLX_MAP, parseSmplxClip, type SmplxClip } from '@/lib/anim/smplx/smplxClip';
import type { Position } from '@/lib/rehab/positions';
import { analysisReps, loadClipAnalysis, type ClipAnalysis } from './analysis';
import { loadClipDisplay, type ClipDisplay } from './display';
import { loadClipMovements, type ClipMovements } from './movements';
import type { RehabLogEntry, SessionClipRef, SessionExerciseRecord, SessionRecord, SideComparison } from './records';

export type { ComparisonCard, Side, SideComparison } from './records';
export type { RehabLogEntry, SessionRecord };

/* ---------- clips ---------- */

interface ClipFactsBase {
  ref: SessionClipRef;
  posture: Position;
  form: FormAnalysis;
  /** The pipeline's reps where it scored them, else segmented from the clip. */
  reps: RepBoundary[];
  angles: AngleSeries;
  /** The pipeline's analysis; null for takes modelled before it existed. */
  analysis: ClipAnalysis | null;
  /** The numbers the app prints (display.npz); null for takes analysed before it existed. */
  display: ClipDisplay | null;
  /** Reach maps (movements.json), fetched only for the digital goniometer exercise; null otherwise. */
  movements: ClipMovements | null;
}

export type ClipFacts =
  | (ClipFactsBase & { rig: 'mhr'; clip: MhrClip })
  | (ClipFactsBase & { rig: 'smplx'; clip: SmplxClip });

export const clipUrl = (path: string) => `/api/sessions/clip?path=${encodeURIComponent(path)}`;

/** The pipeline exports no posture checks yet; say so rather than score nothing. */
const noForm = (exercise: string): FormAnalysis => ({
  exercise,
  error: 'no posture checks were exported with this clip',
  frames: [],
  score: 0,
  wrongPosture: [],
  passing: [],
  worstRisk: 'low',
});

/**
 * The reps the pipeline scored, as frame boundaries the replay can loop.
 * Older takes have no analysis, so they are segmented from the motion instead.
 */
function repsOf(analysis: ClipAnalysis | null, angles: AngleSeries): RepBoundary[] {
  const scored = analysisReps(analysis);
  if (!scored.length) return repsFromSeries(angles);
  return scored.map((r) => ({ startFrame: r.start, endFrame: r.end, peakFrame: r.peakFrame }));
}

const clipCache = new Map<string, Promise<ClipFacts | null>>();

/** Fetch and parse a take once per page life — the list, drawer and replay share it. */
export function loadClipFacts(ref: SessionClipRef, exercise: SessionExerciseRecord): Promise<ClipFacts | null> {
  const cached = clipCache.get(ref.path);
  if (cached) return cached;

  const task = (async (): Promise<ClipFacts | null> => {
    try {
      // Both halves of a take, together: the motion and what was made of it.
      const analysisTask = loadClipAnalysis(ref.path);
      const displayTask = loadClipDisplay(ref.path);
      // Reach maps exist only for the digital goniometer exercise; no point asking for the rest.
      const movementsTask = exercise.id === 'general' ? loadClipMovements(ref.path) : Promise.resolve(null);
      const url = clipUrl(ref.path);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buffer = await res.arrayBuffer();
      const posture: Position = exercise.position || (ref.model === 'mhr' ? 'sitting' : 'standing');
      const [analysis, display, movements] = await Promise.all([analysisTask, displayTask, movementsTask]);
      const base = { ref, posture, analysis, display, movements, form: noForm(exercise.name) };

      if (ref.model === 'mhr') {
        const clip = parseMhrClip(buffer, url);
        const angles = angleSeries(clip, MHR_MAP);
        return { ...base, rig: 'mhr', clip, angles, reps: repsOf(analysis, angles) };
      }
      const clip = parseSmplxClip(buffer, url);
      const angles = angleSeries(clip, SMPLX_MAP);
      return { ...base, rig: 'smplx', clip, angles, reps: repsOf(analysis, angles) };
    } catch (err) {
      console.warn(`[sessions] clip ${ref.path} failed to load`, err);
      return null;
    }
  })();

  clipCache.set(ref.path, task);
  return task;
}

/** Load every take in these sessions; resolves once all have settled. */
export async function loadSessionClips(records: SessionRecord[]): Promise<Map<string, ClipFacts | null>> {
  const jobs = records.flatMap((r) =>
    r.exercises.flatMap((ex) => ex.clips.map(async (ref) => [ref.path, await loadClipFacts(ref, ex)] as const))
  );
  return new Map(await Promise.all(jobs));
}

/* ---------- derived session ---------- */

export interface SessionExercise {
  id: string;
  name: string;
  focus: string;
  position: Position | '';
  /** Loaded takes, in recording order; empty until loaded or when none exist. */
  takes: ClipFacts[];
  /** The first loaded take, for places that show one. */
  facts: ClipFacts | null;
  setsPlanned: number;
  repsPerSet: number;
  plannedReps: number;
  doneReps: number;
  setsDone: number;
  /** Completion, 0-100. */
  pct: number;
  done: boolean;
  /** Recorded motion exists in Storage for this exercise. */
  hasMotion: boolean;
}

export type Intensity = 'low' | 'medium' | 'high' | 'very_high';
/** Only ever flags a session with too few of its exercises actually recorded - never a rep-count/load deviation. */
export type DeviationFlag = 'attendance_drop' | null;

export interface Session {
  id: string;
  sessionId: string;
  patientId: string;
  patient: string;
  condition: string;
  clinic: string;
  physio: string;
  program: string;
  start: Date;
  end: Date | null;
  /** ISO day, for the date filter. */
  day: string;
  modelStatus: string;
  modelError: string | null;
  /** False while this session's takes are still being fetched. */
  clipsLoaded: boolean;
  exercises: SessionExercise[];
  plannedLoad: number;
  executedLoad: number;
  totalEx: number;
  completedEx: number;
  totalSets: number;
  completedSets: number;
  loadDev: number;
  completionPct: number;
  plannedIntensity: Intensity;
  executedIntensity: Intensity;
  deviationFlag: DeviationFlag;
  flagged: boolean;
  hasMotion: boolean;
  /** Left vs right for each one-leg exercise filmed on both sides, as the pipeline wrote them. */
  comparisons: SideComparison[];
}

export const INTENSITY: Record<Intensity, { label: string; color: string }> = {
  low: { label: 'Low', color: 'bg-blue-100 text-blue-700' },
  medium: { label: 'Medium', color: 'bg-amber-100 text-amber-700' },
  high: { label: 'High', color: 'bg-red-100 text-red-700' },
  very_high: { label: 'Very High', color: 'bg-red-200 text-red-800' },
};

const intensityFromLoad = (v: number): Intensity =>
  v >= 120 ? 'very_high' : v >= 80 ? 'high' : v >= 40 ? 'medium' : 'low';

export const isoDay = (d: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function exerciseStats(ex: SessionExerciseRecord, clips: Map<string, ClipFacts | null>): SessionExercise {
  const takes = ex.clips.map((ref) => clips.get(ref.path)).filter((f): f is ClipFacts => !!f);
  // The app prescribes reps, not sets: one set of the prescribed reps.
  const setsPlanned = 1;
  const repsPerSet = ex.plannedReps;
  const plannedReps = setsPlanned * repsPerSet;
  const doneReps = takes.reduce((sum, t) => sum + t.reps.length, 0);
  const setsDone = repsPerSet > 0 ? Math.min(setsPlanned, Math.floor(doneReps / repsPerSet)) : 0;
  const pct = plannedReps > 0 ? Math.min(100, Math.round((doneReps / plannedReps) * 100)) : doneReps > 0 ? 100 : 0;

  return {
    id: ex.id,
    name: ex.name,
    focus: ex.focus,
    position: ex.position,
    takes,
    facts: takes[0] ?? null,
    setsPlanned,
    repsPerSet,
    plannedReps,
    doneReps,
    setsDone,
    pct,
    // Attempted counts as done - the patient does not have to hit every
    // planned rep for the exercise itself to count as complete; `pct` is
    // where the rep shortfall still shows.
    done: doneReps > 0,
    hasMotion: ex.clips.length > 0,
  };
}

/** A session from its record plus whichever takes have loaded so far. */
export function sessionFromRecord(record: SessionRecord, clips: Map<string, ClipFacts | null>): Session {
  const exercises = record.exercises.map((ex) => exerciseStats(ex, clips));
  const clipsLoaded = record.exercises.every((ex) => ex.clips.every((ref) => clips.has(ref.path)));

  const sum = (pick: (e: SessionExercise) => number) => exercises.reduce((a, e) => a + pick(e), 0);
  const plannedLoad = sum((e) => e.plannedReps);
  const executedLoad = sum((e) => e.doneReps);
  const totalEx = exercises.length;
  const completedEx = exercises.filter((e) => e.done).length;
  const loadDev = plannedLoad > 0 ? Math.round(((executedLoad - plannedLoad) / plannedLoad) * 100) : 0;
  const completionPct = plannedLoad > 0 ? Math.min(100, Math.round((executedLoad / plannedLoad) * 100)) : 0;

  // Until the takes are in, whether clips are missing is unknown rather than assumed fine.
  const deviationFlag: DeviationFlag = !clipsLoaded ? null : totalEx > 0 && completedEx / totalEx < 0.6 ? 'attendance_drop' : null;

  const start = new Date(record.start);

  return {
    id: record.id,
    sessionId: record.sessionId,
    patientId: record.patientId,
    patient: record.patient,
    condition: record.condition,
    clinic: record.clinic || '—',
    physio: record.physio,
    program: record.program,
    start,
    end: record.end ? new Date(record.end) : null,
    day: isoDay(start),
    modelStatus: record.modelStatus,
    modelError: record.modelError,
    clipsLoaded,
    exercises,
    plannedLoad,
    executedLoad,
    totalEx,
    completedEx,
    totalSets: sum((e) => e.setsPlanned),
    completedSets: sum((e) => e.setsDone),
    loadDev,
    completionPct,
    plannedIntensity: intensityFromLoad(plannedLoad),
    executedIntensity: intensityFromLoad(executedLoad),
    deviationFlag,
    flagged: !!deviationFlag,
    hasMotion: exercises.some((e) => e.hasMotion),
    comparisons: record.comparisons,
  };
}

/**
 * Why a flagged session is flagged - short, but with the real numbers, so
 * hovering the flag says something a reviewer can act on. The only reason
 * right now is low completion (`DeviationFlag` has one value), so this is a
 * single line rather than a switch; add a branch here if that ever changes.
 */
export function flagReason(s: Pick<Session, 'completedEx' | 'totalEx'>): string {
  const pct = Math.round((s.completedEx / Math.max(1, s.totalEx)) * 100);
  return `${s.completedEx} of ${s.totalEx} exercises recorded (${pct}%) - below 60%`;
}

/* ---------- formatting ---------- */

export const fmtTime = (d: Date | null): string =>
  d ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—';

export const fmtDay = (d: Date): string =>
  d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
