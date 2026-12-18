/**
 * Exercise progress, as the patient app's Progress page reads it
 * (docs/mobile-reference/patient-app-progress.md).
 *
 * One number per clip from its display.npz: the knee's deepest bend held over
 * three rows, or the pipeline's own heel / hip / ankle card. A session keeps
 * its best clip, a day averages its sessions, a week averages its days. Day 0
 * is the first initial-assessment day of the exercise, its best clip, never
 * averaged; week 1 starts the day after it. Higher is always better.
 *
 * Values are whole numbers in steps of 10^-dp, so averages round like the app.
 */

import type { ClipDisplay } from './display';

export type MetricKey = 'knee' | 'heel' | 'hip' | 'ankle';
export type ProgressKind = 'session' | 'initial';

export interface Metric {
  key: MetricKey;
  name: string;
  /** Put straight after the number: '°' or ' cm' (non-breaking). */
  unit: string;
  dp: number;
}

/** One clip's readings: stored value (steps of 10^-dp) per metric. */
export type ClipReadings = Partial<Record<MetricKey, { value: number; dp: number }>>;

/** One recorded session of the exercise, best clip per metric. */
export interface ProgressSession {
  id: string;
  /** ISO time it was filmed. */
  start: string;
  kind: ProgressKind;
  readings: ClipReadings;
}

export interface ProgressPoint {
  /** 'day0', 'w3', or a day key '2026-12-09'. */
  id: string;
  label: string;
  value: number;
  /** Its best session: the day a week opens on. */
  best: number;
  /** For a week, its days; empty otherwise. */
  days: ProgressPoint[];
  /** First and last day of a week, or the day itself. */
  from: Date;
  to: Date;
  week: number | null;
}

export interface ProgressSeries {
  metric: Metric;
  day0: ProgressPoint | null;
  /** The start everything is measured from: Day 0, else the first session. */
  start: { value: number; isDay0: boolean } | null;
  weeks: ProgressPoint[];
}

const METRIC_NAME: Record<MetricKey, string> = {
  knee: 'Knee bend',
  heel: 'Heel height',
  hip: 'Hip angle',
  ankle: 'Ankle angle',
};
export const METRIC_ORDER: MetricKey[] = ['knee', 'heel', 'hip', 'ankle'];
const CARD_UNIT: Partial<Record<MetricKey, string>> = { heel: 'cm', hip: 'deg', ankle: 'deg' };

const scaleOf = (dp: number) => 10 ** Math.min(3, Math.max(0, dp));
/** Dart's round: half away from zero. */
const round = (v: number) => Math.sign(v) * Math.round(Math.abs(v));
const mean = (values: number[]) => round(values.reduce((a, b) => a + b, 0) / values.length);

export function metricOf(key: MetricKey, dp: number): Metric {
  return { key, name: METRIC_NAME[key], unit: key === 'heel' ? ' cm' : '°', dp };
}

/** The most a step moves and still holds steady: 2°, or half a centimetre. */
export const steadyOf = (m: Metric) => (m.unit === '°' ? 2 * scaleOf(m.dp) : Math.floor(scaleOf(m.dp) / 2));
/** Gridline spacing: 10°, or 1 cm. */
export const axisStepOf = (m: Metric) => (m.unit === '°' ? 10 * scaleOf(m.dp) : Math.max(1, scaleOf(m.dp)));

export const formatMetric = (m: Metric, v: number) =>
  `${m.dp === 0 ? String(v) : (v / scaleOf(m.dp)).toFixed(m.dp)}${m.unit}`;
export const signedMetric = (m: Metric, v: number) =>
  v > 0 ? `+${formatMetric(m, v)}` : v < 0 ? `−${formatMetric(m, -v)}` : formatMetric(m, 0);

/** The knee's deepest bend held over three valid rows, whole degrees; null when the clip has none to give. */
function kneeOf(d: ClipDisplay): number | null {
  const t = d.tracks.knee;
  const card = d.cards[d.figure];
  if (!t || !card || card.series !== 'knee' || card.arc?.bend === false) return null;
  const n = t.value.length;
  const scale = scaleOf(t.dp);
  const ok = t.valid.map((v, i) => v && Number.isFinite(t.value[i]));
  const valid = ok.filter(Boolean).length;
  if (n < 3 || valid < Math.max(10, Math.ceil(0.3 * n))) return null;
  // A joint angle (180° straight) is not a bend; the app skips such clips.
  const sorted = t.value.filter((_, i) => ok[i]).sort((a, b) => a - b);
  if (card.arc == null && sorted[Math.floor(sorted.length / 2)] / scale > 120) return null;
  let best = -Infinity;
  for (let i = 1; i < n - 1; i++) {
    if (ok[i - 1] && ok[i] && ok[i + 1]) best = Math.max(best, Math.min(t.value[i - 1], t.value[i], t.value[i + 1]));
  }
  const deg = round(best / scale);
  return Number.isFinite(deg) && deg > 0 && deg <= 165 ? deg : null;
}

/** A clip's readings. Heel, hip and ankle count only on clips whose knee does. */
export function clipReadings(d: ClipDisplay): ClipReadings {
  const knee = kneeOf(d);
  if (knee == null) return {};
  const out: ClipReadings = { knee: { value: knee, dp: 0 } };
  for (const c of d.cards) {
    const key = c.series as MetricKey;
    if (c.value == null || out[key] || CARD_UNIT[key] !== c.unit) continue;
    out[key] = { value: Math.round(c.value), dp: c.dp };
  }
  return out;
}

/** The best of several clips' readings, per metric. */
export function bestReadings(clips: ClipReadings[]): ClipReadings {
  const out: ClipReadings = {};
  for (const r of clips) {
    for (const key of METRIC_ORDER) {
      const x = r[key];
      if (x && (!out[key] || x.value > out[key]!.value)) out[key] = x;
    }
  }
  return out;
}

const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DAY_MS = 86_400_000;
const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** The series for one metric, or null when no session has it. */
export function buildSeries(sessions: ProgressSession[], key: MetricKey): ProgressSeries | null {
  const own = sessions
    .filter((s) => s.readings[key])
    .map((s) => ({ ...s, at: new Date(s.start), value: s.readings[key]!.value, dp: s.readings[key]!.dp }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  if (!own.length) return null;
  const metric = metricOf(key, own[0].dp);

  const firstInitial = own.find((s) => s.kind === 'initial');
  const day0Day = firstInitial ? dayOf(firstInitial.at) : null;
  const day0Sessions = day0Day ? own.filter((s) => s.kind === 'initial' && dayKey(s.at) === dayKey(day0Day)) : [];
  const day0Value = day0Sessions.length ? Math.max(...day0Sessions.map((s) => s.value)) : null;
  const rest = firstInitial ? own.filter((s) => s.at > firstInitial.at && !day0Sessions.includes(s)) : own;

  // Week 1 begins the day after Day 0, else on the first session's day.
  const week1 = day0Day ? addDays(day0Day, 1) : dayOf(own[0].at);
  const byDay = new Map<string, { day: Date; values: number[] }>();
  for (const s of rest) {
    const k = dayKey(s.at);
    if (!byDay.has(k)) byDay.set(k, { day: dayOf(s.at), values: [] });
    byDay.get(k)!.values.push(s.value);
  }
  const byWeek = new Map<number, ProgressPoint[]>();
  for (const [k, { day, values }] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
    const week = Math.max(1, Math.floor(Math.round((day.getTime() - week1.getTime()) / DAY_MS) / 7) + 1);
    const point: ProgressPoint = { id: k, label: shortDate(day), value: mean(values), best: Math.max(...values), days: [], from: day, to: day, week };
    byWeek.set(week, [...(byWeek.get(week) ?? []), point]);
  }
  const weeks = [...byWeek].sort(([a], [b]) => a - b).map(([week, days]): ProgressPoint => ({
    id: `w${week}`,
    label: `Wk ${week}`,
    value: mean(days.map((d) => d.value)),
    best: Math.max(...days.map((d) => d.best)),
    days,
    from: addDays(week1, (week - 1) * 7),
    to: addDays(week1, (week - 1) * 7 + 6),
    week,
  }));
  const day0: ProgressPoint | null =
    day0Value == null || !day0Day
      ? null
      : { id: 'day0', label: 'Day 0', value: day0Value, best: day0Value, days: [], from: day0Day, to: day0Day, week: null };
  const start = day0 ? { value: day0.value, isDay0: true } : { value: own[0].value, isDay0: false };
  return { metric, day0, start, weeks };
}

/** "8–14 Dec", or "28 Dec – 3 Jan" across a month. */
export function weekSpan(p: ProgressPoint): string {
  const sameMonth = p.from.getMonth() === p.to.getMonth();
  return sameMonth
    ? `${p.from.getDate()}–${shortDate(p.to)}`
    : `${shortDate(p.from)} – ${shortDate(p.to)}`;
}

/** "Wed 9 Dec". */
export const dayName = (d: Date) =>
  d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
