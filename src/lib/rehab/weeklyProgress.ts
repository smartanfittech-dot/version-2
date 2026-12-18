/**
 * Weekly ROM progress (server only)
 *
 * Compares the peak joint angle a patient reached this week against last
 * week, plus a short trend. There is no stored "angle" field anywhere -
 * clip.ts's header explains why: a reading only exists inside a clip's own
 * display.npz, decoded on demand. So this module fetches the patient's own
 * sessions (`listOwnSessionRecords`), then decodes display.npz for every clip
 * recorded within the weeks it needs, right here on the server rather than
 * through the per-clip HTTP endpoint the replay page uses.
 *
 * Decoding is a Storage read per clip, so the trend window is capped
 * (`MAX_TREND_WEEKS`, `MAX_DECODES`) rather than opening every clip the
 * patient has ever recorded.
 */

import 'server-only';

import { adminBucket } from '@/lib/firebase/admin';
import { analysisBase } from '@/lib/sessions/analysis';
import { buildDisplay, type DisplayCard } from '@/lib/sessions/display';
import { readNpz } from '@/lib/sessions/npz';
import { listOwnSessionRecords, type SessionClipRef, type SessionRecord } from '@/lib/sessions/records';

const MAX_TREND_WEEKS = 6;
const MAX_DECODES = 150;

export interface JointProgress {
  /** The display card's `series` ("knee", "hip", …), or its label when the pipeline gave none. */
  key: string;
  label: string;
  thisWeekMaxDeg: number | null;
  prevWeekMaxDeg: number | null;
  deltaDeg: number | null;
  deltaPct: number | null;
  sessionsThisWeek: number;
}

export interface SessionLogEntry {
  sessionId: string;
  date: string;
  exerciseName: string;
  jointLabel: string;
  peakAngleDeg: number | null;
  painScore: number | null;
}

export interface WeekTrendPoint {
  weekStart: string;
  /** Peak angle per joint key that week; absent where nothing was recorded. */
  joints: Record<string, number>;
}

export interface WeeklyProgressReport {
  weekStart: string;
  weekEnd: string;
  prevWeekStart: string;
  sessionsThisWeek: number;
  sessionsPrevWeek: number;
  joints: JointProgress[];
  avgDeltaDeg: number | null;
  bestJoint: JointProgress | null;
  attentionJoint: JointProgress | null;
  sessionLog: SessionLogEntry[];
  trend: WeekTrendPoint[];
}

function startOfWeek(d: Date): Date {
  const date = new Date(d);
  date.setHours(0, 0, 0, 0);
  const day = date.getDay();
  date.setDate(date.getDate() + ((day === 0 ? -6 : 1) - day));
  return date;
}

const addDays = (d: Date, n: number) => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};

const inRange = (iso: string, start: Date, end: Date) => {
  const t = new Date(iso).getTime();
  return t >= start.getTime() && t < end.getTime();
};

export const jointLabel = (key: string) => (key ? key[0].toUpperCase() + key.slice(1) : 'Reading');

/** A clip's display values, decoded straight from Storage; null on a clip with none yet. */
export async function decodeClip(path: string): Promise<DisplayCard[] | null> {
  try {
    const [buf] = await adminBucket().file(`${analysisBase(path)}display.npz`).download();
    return buildDisplay(readNpz(buf)).cards;
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code !== 404) console.warn('[weeklyProgress] failed to decode', path, error);
    return null;
  }
}

/** The angle (degrees) each "deg" card on a clip read, keyed by its joint series/label. */
export function angleCards(cards: DisplayCard[]): Map<string, { label: string; deg: number }> {
  const out = new Map<string, { label: string; deg: number }>();
  for (const c of cards) {
    if (c.value == null || (c.unit !== 'deg' && c.unit !== '')) continue;
    const key = c.series || c.label;
    const deg = c.value / 10 ** c.dp;
    const prev = out.get(key);
    if (!prev || deg > prev.deg) out.set(key, { label: c.series ? jointLabel(c.series) : c.label, deg });
  }
  return out;
}

const JOINT_WORDS = ['ankle', 'knee', 'hip', 'shoulder', 'elbow', 'wrist', 'trunk', 'neck', 'spine'];

/** The joint a `clip_status` card's label names, or the label itself slugified when none matches. */
function jointKeyFromCardLabel(label: string): string {
  const lower = label.toLowerCase();
  return JOINT_WORDS.find((w) => lower.includes(w)) ?? lower.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/**
 * `angleCards`'s shape, built from the lightweight `cards` map the pipeline
 * also writes straight onto the session document (`SessionClipRef.cards`) -
 * used only as a fallback, when the clip's own `display.npz` could not be
 * decoded, so a missing or corrupt Storage object does not blank out a week
 * Firestore already has numbers for. Only card labels that read as an angle
 * ("… angle", "… bend") are kept; a height or a hold time is not a ROM
 * reading, so taking it through this path would misreport it as degrees.
 */
export function cardsAsAngles(cards: Record<string, number> | null): Map<string, { label: string; deg: number }> | null {
  if (!cards) return null;
  const out = new Map<string, { label: string; deg: number }>();
  for (const [label, value] of Object.entries(cards)) {
    if (!/angle|bend/i.test(label) || !Number.isFinite(value)) continue;
    const key = jointKeyFromCardLabel(label);
    const prev = out.get(key);
    if (!prev || value > prev.deg) out.set(key, { label: jointLabel(key), deg: value });
  }
  return out.size ? out : null;
}

interface DecodedClip {
  session: SessionRecord;
  exerciseName: string;
  clip: SessionClipRef;
  angles: Map<string, { label: string; deg: number }>;
}

async function decodeSessionsWithin(sessions: SessionRecord[], cap: number): Promise<DecodedClip[]> {
  const jobs: { session: SessionRecord; exerciseName: string; clip: SessionClipRef }[] = [];
  for (const session of sessions) {
    for (const exercise of session.exercises) {
      for (const clip of exercise.clips) jobs.push({ session, exerciseName: exercise.name, clip });
    }
  }
  const capped = jobs.slice(0, cap);
  const decoded = await Promise.all(capped.map((j) => decodeClip(j.clip.path)));
  return capped
    .map((j, i) => ({ ...j, angles: decoded[i] ? angleCards(decoded[i]!) : cardsAsAngles(j.clip.cards) }))
    .filter((j): j is DecodedClip => j.angles != null);
}

/**
 * This week's ROM report for `patientUid`, compared against last week.
 * `weekOffset` of -1 looks at the week before, etc; 0 is the current week.
 */
export async function weeklyProgress(patientUid: string, weekOffset = 0): Promise<WeeklyProgressReport> {
  const sessions = await listOwnSessionRecords(patientUid);

  const weekStart = addDays(startOfWeek(new Date()), weekOffset * 7);
  const weekEnd = addDays(weekStart, 7);
  const prevWeekStart = addDays(weekStart, -7);
  const trendStart = addDays(weekStart, -(MAX_TREND_WEEKS - 1) * 7);

  const sessionsThisWeek = sessions.filter((s) => inRange(s.start, weekStart, weekEnd));
  const sessionsPrevWeek = sessions.filter((s) => inRange(s.start, prevWeekStart, weekStart));
  const sessionsInTrend = sessions.filter((s) => inRange(s.start, trendStart, weekEnd));

  const decoded = await decodeSessionsWithin(sessionsInTrend, MAX_DECODES);

  const jointKeys = new Set<string>();
  for (const d of decoded) for (const key of d.angles.keys()) jointKeys.add(key);

  const maxInRange = (key: string, start: Date, end: Date) => {
    let best: number | null = null;
    for (const d of decoded) {
      if (!inRange(d.session.start, start, end)) continue;
      const hit = d.angles.get(key);
      if (hit && (best == null || hit.deg > best)) best = hit.deg;
    }
    return best;
  };

  const joints: JointProgress[] = [...jointKeys].map((key) => {
    const thisWeekMaxDeg = maxInRange(key, weekStart, weekEnd);
    const prevWeekMaxDeg = maxInRange(key, prevWeekStart, weekStart);
    const deltaDeg = thisWeekMaxDeg != null && prevWeekMaxDeg != null ? thisWeekMaxDeg - prevWeekMaxDeg : null;
    const deltaPct = deltaDeg != null && prevWeekMaxDeg ? (deltaDeg / prevWeekMaxDeg) * 100 : null;
    const label = decoded.find((d) => d.angles.has(key))?.angles.get(key)?.label ?? jointLabel(key);
    return {
      key,
      label,
      thisWeekMaxDeg,
      prevWeekMaxDeg,
      deltaDeg,
      deltaPct,
      sessionsThisWeek: new Set(
        decoded.filter((d) => d.angles.has(key) && inRange(d.session.start, weekStart, weekEnd)).map((d) => d.session.id)
      ).size,
    };
  });

  const withDelta = joints.filter((j): j is JointProgress & { deltaDeg: number } => j.deltaDeg != null);
  const avgDeltaDeg = withDelta.length ? withDelta.reduce((sum, j) => sum + j.deltaDeg, 0) / withDelta.length : null;
  const bestJoint = withDelta.length ? withDelta.reduce((a, b) => (b.deltaDeg > a.deltaDeg ? b : a)) : null;
  const attentionCandidates = withDelta.filter((j) => j.deltaDeg < 0);
  const attentionJoint = attentionCandidates.length
    ? attentionCandidates.reduce((a, b) => (b.deltaDeg < a.deltaDeg ? b : a))
    : null;

  const sessionLog: SessionLogEntry[] = decoded
    .filter((d) => inRange(d.session.start, weekStart, weekEnd))
    .map((d) => {
      const best = [...d.angles.values()].reduce<{ label: string; deg: number } | null>(
        (a, b) => (!a || b.deg > a.deg ? b : a),
        null
      );
      return {
        sessionId: d.session.sessionId,
        date: d.session.start,
        exerciseName: d.exerciseName,
        jointLabel: best?.label ?? '—',
        peakAngleDeg: best?.deg ?? null,
        painScore: d.clip.log?.painScore ?? null,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const trend: WeekTrendPoint[] = Array.from({ length: MAX_TREND_WEEKS }, (_, i) => {
    const start = addDays(trendStart, i * 7);
    const end = addDays(start, 7);
    const points: Record<string, number> = {};
    for (const key of jointKeys) {
      const v = maxInRange(key, start, end);
      if (v != null) points[key] = v;
    }
    return { weekStart: start.toISOString(), joints: points };
  });

  return {
    weekStart: weekStart.toISOString(),
    weekEnd: weekEnd.toISOString(),
    prevWeekStart: prevWeekStart.toISOString(),
    sessionsThisWeek: sessionsThisWeek.length,
    sessionsPrevWeek: sessionsPrevWeek.length,
    joints: joints.sort((a, b) => a.label.localeCompare(b.label)),
    avgDeltaDeg,
    bestJoint,
    attentionJoint,
    sessionLog,
    trend,
  };
}
