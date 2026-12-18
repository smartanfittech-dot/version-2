/**
 * Per-exercise progress (server only)
 *
 * Companion to weeklyProgress.ts, grouped the other way round: one series per
 * exercise, oldest session first, rather than one series per joint per
 * calendar week. Built for a "compare latest session with Day 0 intake (or
 * the previous session)" view - the angle still only exists inside each
 * clip's own display.npz (see weeklyProgress.ts's header), decoded on demand
 * the same way the weekly report does.
 *
 * Reps are cheaper: the patient's own app already counts them and writes
 * `reps_actual` onto that take's `rehab_log` entry (`RehabLogEntry.repsActual`),
 * so there is no Storage round trip for this metric - it piggybacks on the
 * same per-clip log read that already carries the pain score.
 */

import 'server-only';

import { listOwnSessionRecords, type SessionClipRef, type SessionExerciseRecord, type SessionRecord } from '@/lib/sessions/records';
import { angleCards, cardsAsAngles, decodeClip } from './weeklyProgress';

const MAX_DECODES = 150;

export interface ExerciseSessionPoint {
  sessionId: string;
  /** ISO time the recording started. */
  date: string;
  /** This take's best angle reading, if any clip of this exercise had one. */
  angleDeg: number | null;
  jointLabel: string;
  painScore: number | null;
  /** Completed reps, segmented by the pipeline; null when no analysis exists yet. */
  reps: number | null;
  /** Where the reading came from - the session's program, in the patient's own words. */
  source: string;
  /** True for the earliest recorded session of this exercise - Day 0 intake. */
  isIntake: boolean;
}

export interface ExerciseOption {
  id: string;
  name: string;
  /** Oldest first. */
  sessions: ExerciseSessionPoint[];
}

export interface ExerciseProgressReport {
  exercises: ExerciseOption[];
}

const SOURCE_LABEL: Record<string, string> = {
  'Initial assessment': 'Initial assessment recording',
  'General assessment': 'General assessment recording',
};

const sourceLabel = (program: string) => SOURCE_LABEL[program] ?? (program ? `${program} session` : 'Recorded session');

/**
 * Every exercise the patient has ever recorded, each as a chronological
 * series of readings - the data a "latest vs Day 0 / vs previous session"
 * comparison is built from.
 */
export async function exerciseProgress(patientUid: string): Promise<ExerciseProgressReport> {
  const sessions = await listOwnSessionRecords(patientUid);

  const jobs: { session: SessionRecord; exercise: SessionExerciseRecord; clip: SessionClipRef }[] = [];
  for (const session of sessions) {
    for (const exercise of session.exercises) {
      for (const clip of exercise.clips) jobs.push({ session, exercise, clip });
    }
  }
  // Newest sessions matter most for a comparison view, so cap from the end
  // (`listOwnSessionRecords` returns newest first) rather than the start.
  const capped = jobs.slice(0, MAX_DECODES);

  const angleResults = await Promise.all(capped.map((j) => decodeClip(j.clip.path)));

  const byExercise = new Map<string, ExerciseOption>();
  capped.forEach((job, i) => {
    const angles = angleResults[i] ? angleCards(angleResults[i]!) : cardsAsAngles(job.clip.cards);
    const best = angles
      ? [...angles.values()].reduce<{ label: string; deg: number } | null>((a, b) => (!a || b.deg > a.deg ? b : a), null)
      : null;

    const key = job.exercise.id || job.exercise.name.toLowerCase();
    const option = byExercise.get(key) ?? { id: key, name: job.exercise.name, sessions: [] };
    option.sessions.push({
      sessionId: job.session.sessionId,
      date: job.session.start,
      angleDeg: best?.deg ?? null,
      jointLabel: best?.label ?? '—',
      painScore: job.clip.log?.painScore ?? null,
      reps: job.clip.log?.repsActual ?? null,
      source: sourceLabel(job.session.program),
      isIntake: false, // set once the series is sorted, below
    });
    byExercise.set(key, option);
  });

  const exercises = [...byExercise.values()]
    .map((option) => {
      const sorted = [...option.sessions].sort((a, b) => a.date.localeCompare(b.date));
      if (sorted.length) sorted[0] = { ...sorted[0], isIntake: true };
      return { ...option, sessions: sorted };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return { exercises };
}
