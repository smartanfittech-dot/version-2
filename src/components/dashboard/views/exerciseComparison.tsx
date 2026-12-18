/**
 * Exercise comparison — one exercise's latest reading against Day 0 intake
 * or the previous session.
 *
 * Sits alongside the weekly joint/week report (`weeklyProgress.tsx`) rather
 * than replacing it: that view answers "how is each joint trending this
 * week?", this one answers "how does today's heel-slide compare with my
 * first one?" for a single exercise at a time. Every reading comes from
 * `exerciseProgress()` (lib/rehab/exerciseProgress.ts) — real angle/pain/rep
 * data decoded from the patient's own recorded sessions, nothing invented
 * client-side beyond the headline sentence and the bar widths.
 */

'use client';

import { useMemo, useState } from 'react';
import { BORDER, INK, MUTED } from '../ui';
import type { ExerciseProgressReport, ExerciseSessionPoint } from '@/lib/rehab/exerciseProgress';

const TEAL = '#10806C';
const TEAL_SOFT = '#E3F3EF';
const GREEN = '#1D8A4A';
const GREEN_BG = '#E6F6EC';
const AMBER = '#B8660B';
const AMBER_BG = '#FDF1E3';
const SHELF = '#F7F9F8';
const HERO_BG = '#103C33';
const HERO_MUTED = '#C4DFD8';
const HERO_RAIL = 'rgba(255,255,255,0.16)';

type Reference = 'intake' | 'previous';
type MetricKey = 'angle' | 'pain' | 'reps';

const fmtDeg = (v: number | null) => (v == null ? 'Unrecorded' : `${Math.round(v * 10) / 10}°`);
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const METRIC_GET: Record<MetricKey, (p: ExerciseSessionPoint) => number | null> = {
  angle: (p) => p.angleDeg,
  pain: (p) => p.painScore,
  reps: (p) => p.reps,
};

const METRIC_FORMAT: Record<MetricKey, (v: number | null) => string> = {
  angle: fmtDeg,
  pain: (v) => (v == null ? 'Unrecorded' : `${v} / 10`),
  reps: (v) => (v == null ? 'Unrecorded' : `${v} rep${v === 1 ? '' : 's'}`),
};

/** Pain is the one metric where going down is the win. */
const LOWER_IS_BETTER: Record<MetricKey, boolean> = { angle: false, pain: true, reps: false };

function meaningFor(key: MetricKey, change: number | null): string {
  if (change == null) return 'Comparison unavailable';
  if (change === 0) return 'Unchanged';
  if (key === 'pain') return change < 0 ? 'Less pain' : 'More pain';
  if (key === 'reps') return change > 0 ? 'More reps' : 'Fewer reps';
  return change > 0 ? 'More movement' : 'Less movement';
}

function toneFor(key: MetricKey, change: number | null): 'good' | 'worse' | 'neutral' {
  if (change == null || change === 0) return 'neutral';
  const better = LOWER_IS_BETTER[key] ? change < 0 : change > 0;
  return better ? 'good' : 'worse';
}

const METRIC_LABEL: Record<MetricKey, string> = {
  angle: 'Peak angle reached',
  pain: 'Pain reported',
  reps: 'Completed repetitions',
};

function Tag({ tone, children }: { tone: 'good' | 'worse' | 'neutral'; children: React.ReactNode }) {
  const style =
    tone === 'good'
      ? { background: GREEN_BG, color: GREEN }
      : tone === 'worse'
        ? { background: AMBER_BG, color: AMBER }
        : { background: SHELF, color: MUTED };
  return (
    <span className="font-bold" style={{ fontSize: '0.76rem', padding: '2px 8px', borderRadius: 999, ...style }}>
      {children}
    </span>
  );
}

function ReferenceToggle({ value, onChange, hasPrevious }: { value: Reference; onChange: (v: Reference) => void; hasPrevious: boolean }) {
  const option = (v: Reference, label: string, disabled?: boolean) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(v)}
      className="rounded-full font-semibold transition-colors disabled:opacity-40"
      style={{
        fontSize: '0.8rem',
        padding: '6px 12px',
        border: `1px solid ${value === v ? TEAL : BORDER}`,
        background: value === v ? TEAL : '#fff',
        color: value === v ? '#fff' : '#3F4745',
      }}
    >
      {label}
    </button>
  );
  return (
    <div className="flex items-center gap-1.5" style={{ background: SHELF, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 4 }}>
      <span className="pl-1.5 font-semibold" style={{ fontSize: '0.78rem', color: MUTED }}>
        Compare with
      </span>
      {option('intake', 'Day 0 intake')}
      {option('previous', 'Previous session', !hasPrevious)}
    </div>
  );
}

/** A reference-vs-latest reading, as a labelled bar against the bigger of the two. */
function AngleMeter({ label, deg, dateIso, latest, scaleMax }: { label: string; deg: number | null; dateIso: string; latest?: boolean; scaleMax: number }) {
  const pct = deg != null && scaleMax > 0 ? Math.min(100, (deg / scaleMax) * 100) : 0;
  return (
    <div className="mb-2.5 last:mb-0">
      <div className="flex items-baseline justify-between" style={{ fontSize: '0.82rem' }}>
        <span style={{ color: HERO_MUTED }}>
          {label} · {fmtDate(dateIso)}
        </span>
        <strong>{fmtDeg(deg)}</strong>
      </div>
      <span className="block overflow-hidden" style={{ height: 8, borderRadius: 5, background: HERO_RAIL, marginTop: 5 }}>
        <span
          className="block h-full"
          style={{ width: `${pct}%`, borderRadius: 'inherit', background: latest ? '#C7EB88' : '#9CCABA' }}
        />
      </span>
    </div>
  );
}

export function ExerciseComparison({ report }: { report: ExerciseProgressReport }) {
  const exercises = useMemo(() => report.exercises.filter((e) => e.sessions.length > 0), [report.exercises]);
  const [exerciseId, setExerciseId] = useState(exercises[0]?.id ?? '');
  const [reference, setReference] = useState<Reference>('intake');

  const exercise = exercises.find((e) => e.id === exerciseId) ?? exercises[0];

  if (!exercise) {
    return (
      <div
        className="text-center"
        style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 14, padding: '2.5rem 1.25rem', color: MUTED, fontSize: '0.88rem' }}
      >
        No recorded exercises yet. Once a session finishes processing, its history will show up here.
      </div>
    );
  }

  const sessions = exercise.sessions; // oldest first
  const latest = sessions[sessions.length - 1];
  const intake = sessions[0];
  const previous = sessions.length > 1 ? sessions[sessions.length - 2] : null;
  const refPoint = reference === 'intake' ? intake : previous;
  const comparable = refPoint && refPoint.sessionId !== latest.sessionId ? refPoint : null;
  const refName = reference === 'intake' ? 'Day 0 intake' : 'the previous session';

  const angleDelta = comparable && comparable.angleDeg != null && latest.angleDeg != null ? latest.angleDeg - comparable.angleDeg : null;

  const headline =
    latest.angleDeg == null
      ? 'No angle reading yet'
      : angleDelta == null
        ? 'First recording available'
        : angleDelta === 0
          ? `${latest.jointLabel !== '—' ? latest.jointLabel : 'Movement'} held steady`
          : `${Math.abs(Math.round(angleDelta * 10) / 10)}° ${angleDelta > 0 ? 'more' : 'less'} ${
              latest.jointLabel !== '—' ? latest.jointLabel.toLowerCase() : 'movement'
            }`;

  const narrative = comparable
    ? `Latest reading: ${fmtDeg(latest.angleDeg)} in "${exercise.name}" on ${fmtDate(latest.date)}, compared with ${fmtDeg(
        comparable.angleDeg
      )} at ${refName} (${fmtDate(comparable.date)}).`
    : `There is no ${refName} recording for this exercise yet. The latest reading is shown below.`;

  const scaleMax = Math.max(latest.angleDeg ?? 0, comparable?.angleDeg ?? 0, 10) * 1.15;

  const metrics: { key: MetricKey; change: number | null }[] = (['angle', 'pain', 'reps'] as MetricKey[]).map((key) => {
    const latestVal = METRIC_GET[key](latest);
    const compareVal = comparable ? METRIC_GET[key](comparable) : null;
    const change = latestVal != null && compareVal != null ? latestVal - compareVal : null;
    return { key, change };
  });

  const timeline = [...sessions].reverse(); // newest first

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold" style={{ fontSize: '1rem', margin: 0, color: INK }}>
            Exercise comparison
          </h2>
          <p style={{ fontSize: '0.8rem', color: MUTED, margin: '2px 0 0' }}>Latest session against Day 0 intake or your previous one</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-2" style={{ fontSize: '0.82rem', color: MUTED, fontWeight: 600 }}>
            Exercise
            <select
              value={exercise.id}
              onChange={(e) => setExerciseId(e.target.value)}
              className="font-semibold"
              style={{ fontSize: '0.84rem', padding: '7px 10px', border: `1px solid ${BORDER}`, borderRadius: 8, color: INK, background: '#fff' }}
            >
              {exercises.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <ReferenceToggle value={reference} onChange={setReference} hasPrevious={!!previous} />
        </div>
      </div>

      <div className="grid gap-4" style={{ background: HERO_BG, color: '#fff', borderRadius: 16, padding: '22px 26px', gridTemplateColumns: '1.1fr 1fr' }}>
        <div>
          <small style={{ color: HERO_MUTED }}>
            {exercise.name} · Since {reference === 'intake' ? 'Day 0' : 'previous session'}
          </small>
          <h3 className="font-bold" style={{ fontSize: '1.7rem', lineHeight: 1.15, margin: '8px 0 10px', letterSpacing: '-0.02em' }}>
            {headline}
          </h3>
          <p style={{ color: '#D6EAE5', fontSize: '0.88rem', margin: 0 }}>{narrative}</p>
        </div>
        <div className="flex flex-col justify-center">
          {comparable && <AngleMeter label={reference === 'intake' ? 'Day 0' : 'Previous'} deg={comparable.angleDeg} dateIso={comparable.date} scaleMax={scaleMax} />}
          <AngleMeter label="Latest" deg={latest.angleDeg} dateIso={latest.date} latest scaleMax={scaleMax} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr]">
        <div style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 14, padding: '18px 20px' }}>
          <h3 className="font-bold" style={{ fontSize: '0.95rem', margin: 0, color: INK }}>
            What changed?
          </h3>
          <p style={{ fontSize: '0.78rem', color: MUTED, margin: '2px 0 14px' }}>Latest reading against the selected reference</p>
          <div className="flex flex-col">
            {metrics.map(({ key, change }) => {
              const latestVal = METRIC_GET[key](latest);
              const compareVal = comparable ? METRIC_GET[key](comparable) : null;
              return (
                <div key={key} className="py-3" style={{ borderBottom: `1px solid ${SHELF}` }}>
                  <div className="flex items-center justify-between">
                    <strong style={{ fontSize: '0.86rem', color: INK }}>{METRIC_LABEL[key]}</strong>
                    <Tag tone={toneFor(key, change)}>{meaningFor(key, change)}</Tag>
                  </div>
                  <div className="font-bold" style={{ fontSize: '1.2rem', color: INK, marginTop: 4 }}>
                    {METRIC_FORMAT[key](latestVal)}
                  </div>
                  <small style={{ color: MUTED }}>
                    {comparable ? `${METRIC_FORMAT[key](compareVal)} at ${refName}` : 'No matching reference session'}
                  </small>
                </div>
              );
            })}
          </div>
        </div>

        <div style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 14, padding: '18px 20px' }}>
          <h3 className="font-bold" style={{ fontSize: '0.95rem', margin: 0, color: INK }}>
            Recording history
          </h3>
          <p style={{ fontSize: '0.78rem', color: MUTED, margin: '2px 0 14px' }}>{exercise.name} · Most recent first</p>
          <div className="flex flex-col gap-3">
            {timeline.map((s) => (
              <div key={`${s.sessionId}-${s.date}`} className="grid gap-2.5" style={{ gridTemplateColumns: '16px 1fr' }}>
                <span
                  className="mt-1.5 shrink-0"
                  style={{ height: 11, width: 11, borderRadius: '50%', background: TEAL, border: '2px solid #fff', outline: `1px solid ${TEAL_SOFT}` }}
                />
                <div>
                  <strong style={{ fontSize: '0.86rem', color: INK }}>
                    {fmtDate(s.date)} · {fmtDeg(s.angleDeg)} {s.jointLabel !== '—' ? s.jointLabel.toLowerCase() : ''}
                    {s.isIntake ? ' · Day 0' : ''}
                  </strong>
                  <small className="block" style={{ color: MUTED }}>
                    {s.source}
                  </small>
                  <small className="block" style={{ color: MUTED }}>
                    {s.reps == null ? 'Reps unrecorded' : `${s.reps} rep${s.reps === 1 ? '' : 's'}`} ·{' '}
                    {s.painScore == null ? 'Pain unrecorded' : `Pain ${s.painScore}/10`}
                  </small>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
