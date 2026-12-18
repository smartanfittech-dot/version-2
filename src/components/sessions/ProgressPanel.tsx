'use client';

/**
 * The viewer's Progress tab: one exercise's line chart, as the patient app's
 * Progress page draws it (docs/mobile-reference/patient-app-progress.md).
 * Day 0, then one point per week; click a week to see its days.
 */

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronLeft, Flag, TrendingDown, TrendingUp } from '@/components/icons';
import { loadExerciseProgressAction } from '@/app/dashboard/exercise-progress-actions';
import {
  METRIC_ORDER,
  buildSeries,
  dayName,
  formatMetric,
  signedMetric,
  steadyOf,
  weekSpan,
  type Metric,
  type MetricKey,
  type ProgressPoint,
  type ProgressSeries,
  type ProgressSession,
} from '@/lib/sessions/progress';
import ProgressChart, { TREND } from './ProgressChart';

type Loaded = { sessions: ProgressSession[] } | { error: string };
/** Per patient and exercise, for as long as the page is open. */
const loaded = new Map<string, Promise<Loaded>>();

function useSessions(patientId: string, exerciseId: string): Loaded | null {
  const key = `${patientId}|${exerciseId}`;
  const [state, setState] = useState<{ key: string; data: Loaded } | null>(null);
  useEffect(() => {
    let live = true;
    if (!loaded.has(key)) {
      const p = loadExerciseProgressAction(patientId, exerciseId).catch(() => ({ error: 'Could not load progress.' }));
      loaded.set(key, p);
      // A failure is not kept: the next visit asks again.
      p.then((d) => 'error' in d && loaded.delete(key));
    }
    loaded.get(key)!.then((data) => live && setState({ key, data }));
    return () => {
      live = false;
    };
  }, [key, patientId, exerciseId]);
  return state?.key === key ? state.data : null;
}

export default function ProgressPanel({
  patientId,
  exerciseId,
  exerciseName,
}: {
  patientId: string;
  exerciseId: string;
  exerciseName: string;
}) {
  const data = useSessions(patientId, exerciseId);
  const all = useMemo(() => {
    if (!data || 'error' in data) return [];
    return METRIC_ORDER.map((k) => buildSeries(data.sessions, k)).filter((s): s is ProgressSeries => s != null);
  }, [data]);
  const [picked, setPicked] = useState<MetricKey>('knee');
  const series = all.find((s) => s.metric.key === picked) ?? all[0] ?? null;

  if (!data) return <p className="m-prog-empty">Loading progress…</p>;
  if ('error' in data) return <p className="m-prog-empty">{data.error}</p>;
  if (!series) {
    return <p className="m-prog-empty">No knee readings for {exerciseName} yet, so there is no progress to draw.</p>;
  }
  return (
    <div className="m-prog">
      {all.length > 1 && (
        <div className="m-prog-tabs" role="tablist" aria-label="Reading">
          {all.map((s) => (
            <button
              key={s.metric.key}
              type="button"
              role="tab"
              aria-selected={s === series}
              className={s === series ? 'on' : ''}
              onClick={() => setPicked(s.metric.key)}
            >
              {s.metric.name}
            </button>
          ))}
        </div>
      )}
      {/* Keyed: a new exercise or reading starts on its latest week, closed. */}
      <SeriesCard key={`${exerciseId}|${series.metric.key}`} series={series} exerciseName={exerciseName} />
    </div>
  );
}

const startName = (s: ProgressSeries) => (s.start?.isDay0 ? 'Day 0' : 'first session');
const latestOf = (s: ProgressSeries) => s.weeks.at(-1) ?? null;

function SeriesCard({ series, exerciseName }: { series: ProgressSeries; exerciseName: string }) {
  const { metric, day0, weeks } = series;
  const allPoints = useMemo(() => [...(day0 ? [day0] : []), ...weeks], [day0, weeks]);
  const [openWeek, setOpenWeek] = useState<ProgressPoint | null>(null);
  const [chosenId, setChosenId] = useState(allPoints.at(-1)!.id);
  const points = openWeek ? openWeek.days : allPoints;
  const chosen = points.find((p) => p.id === chosenId) ?? points.at(-1)!;

  const pick = (p: ProgressPoint) => {
    if (openWeek || !p.week) return setChosenId(p.id);
    // A week opens on the day of its best session.
    setOpenWeek(p);
    setChosenId([...p.days].reverse().find((d) => d.best === p.best)?.id ?? p.days.at(-1)!.id);
  };
  const back = () => {
    if (openWeek) setChosenId(openWeek.id);
    setOpenWeek(null);
  };

  return (
    <section className="m-prog-card">
      <Headline series={series} exerciseName={exerciseName} />
      <div className="m-prog-head">
        <b>{openWeek ? `Week ${openWeek.week}` : 'Progress'}</b>
        {openWeek ? (
          <button type="button" className="m-prog-back" onClick={back}>
            <ChevronLeft size={13} /> All weeks
          </button>
        ) : (
          <span>{sinceText(series)}</span>
        )}
      </div>
      <p className="m-prog-sub">
        {openWeek
          ? `${weekSpan(openWeek)}. Each point is a day’s average.`
          : 'Each point is a week’s average. Click a week to see its days.'}
      </p>
      {points.length > 1 && <TrendKey metric={metric} />}
      <ProgressChart
        key={openWeek?.id ?? 'weeks'}
        metric={metric}
        points={points}
        chosen={chosen}
        day0={day0}
        onPick={pick}
      />
      <ChosenRow series={series} point={chosen} />
      <Callout metric={metric} points={points} point={chosen} />
    </section>
  );
}

function Headline({ series, exerciseName }: { series: ProgressSeries; exerciseName: string }) {
  const { metric, start } = series;
  const latest = latestOf(series);
  const gain = latest && start ? latest.value - start.value : null;
  const thisWeek = latest && latest.to >= new Date(new Date().setHours(0, 0, 0, 0));
  const tone = gain == null || gain === 0 ? '' : gain > 0 ? 'up' : 'down';
  return (
    <header className="m-prog-top">
      <p className="m-prog-eyebrow">
        {exerciseName} · {metric.name} · all sessions
      </p>
      <p className={`m-prog-big ${tone}`}>
        {gain == null ? formatMetric(metric, start!.value) : signedMetric(metric, gain)}
        <small>{gain == null ? (start?.isDay0 ? 'on Day 0' : 'first session') : `since ${startName(series)}`}</small>
      </p>
      <p className="m-prog-line">
        {latest && start
          ? `${exerciseName}: ${formatMetric(metric, start.value)} on ${startName(series)}, ${formatMetric(metric, latest.value)} average ${thisWeek ? 'this week' : `week ${latest.week}`}.`
          : `${exerciseName}: ${formatMetric(metric, start!.value)} on ${startName(series)}.`}
      </p>
    </header>
  );
}

function sinceText(series: ProgressSeries): string {
  const latest = latestOf(series);
  if (!latest || !series.start) return 'Click the line';
  return `${signedMetric(series.metric, latest.value - series.start.value)} since ${startName(series)}`;
}

function TrendKey({ metric }: { metric: Metric }) {
  return (
    <div className="m-prog-key">
      <span style={{ ['--c' as string]: TREND.up }}>Improving</span>
      <span style={{ ['--c' as string]: TREND.steady }}>Holding steady</span>
      <span style={{ ['--c' as string]: TREND.down }}>{metric.key === 'knee' ? 'Bending less' : 'Going down'}</span>
    </div>
  );
}

/** "Week 5 average, 108°", "Day 0, 62°", "Wed 9 Dec, 105°". */
function pointName(p: ProgressPoint): string {
  return p.id === 'day0' ? 'Day 0' : p.week != null && p.days.length ? `Week ${p.week} average` : dayName(p.from);
}

function ChosenRow({ series, point }: { series: ProgressSeries; point: ProgressPoint }) {
  const { metric, start } = series;
  let right = 'Film again to compare';
  if (point.id === 'day0') right = 'Everything is measured from here';
  else if (start && (start.isDay0 || series.weeks.length + (series.day0 ? 1 : 0) > 1)) {
    const d = point.value - start.value;
    const [more, less] = metric.key === 'knee' ? ['deeper than', 'less than'] : ['higher than', 'lower than'];
    const word = d > 0 ? more : d < 0 ? less : 'change from';
    const from = start.isDay0 ? 'Day 0' : 'the first session';
    right = `${formatMetric(metric, Math.abs(d))} ${word} ${from} (${formatMetric(metric, start.value)})`;
  }
  return (
    <div className="m-prog-row">
      <b>
        {pointName(point)}, {formatMetric(metric, point.value)}
      </b>
      <span>{right}</span>
    </div>
  );
}

function Callout({ metric, points, point }: { metric: Metric; points: ProgressPoint[]; point: ProgressPoint }) {
  const i = points.indexOf(point);
  const prev = i > 0 ? points[i - 1] : null;
  const at = (p: ProgressPoint) => `${pointName(p)} (${formatMetric(metric, p.value)})`;
  if (!prev) {
    return (
      <div className="m-prog-callout" style={{ ['--c' as string]: TREND.start }}>
        <b>
          <Flag size={14} /> Where the graph starts
        </b>
        <p>
          {metric.name} {formatMetric(metric, point.value)} here.{' '}
          {points.length > 1 ? 'Click the line after it to see what changed.' : 'The line grows from the next session.'}
        </p>
      </div>
    );
  }
  const d = point.value - prev.value;
  const trend = d > steadyOf(metric) ? 'up' : d < -steadyOf(metric) ? 'down' : 'steady';
  const Icon = trend === 'up' ? TrendingUp : trend === 'down' ? TrendingDown : ArrowRight;
  const title = trend === 'up' ? 'Improving' : trend === 'steady' ? 'Holding steady' : metric.key === 'knee' ? 'Bending less' : 'Going down';
  const lead =
    trend === 'steady'
      ? `Only a ${signedMetric(metric, d)} change`
      : `${metric.name} ${d > 0 ? 'up' : 'down'} ${formatMetric(metric, Math.abs(d))}`;
  return (
    <div className="m-prog-callout" style={{ ['--c' as string]: TREND[trend] }}>
      <b>
        <Icon size={14} /> {title}
      </b>
      <p>
        {lead}: from {at(prev)} to {at(point)}.
      </p>
    </div>
  );
}
