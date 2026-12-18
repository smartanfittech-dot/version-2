/**
 * Weekly progress report — a patient's own range-of-motion gains.
 *
 * Every number here is read straight from `weeklyProgress()` (the ROM reading
 * comes from each clip's display.npz, decoded server-side — see that
 * module's header); nothing is invented client-side beyond the gauge/trend
 * drawing math and the coach's-note sentence, which is template text filled
 * in from the same figures the stat cards show.
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { DataTable, type Column, BORDER, INK, MUTED } from '../ui';
import { ChevronLeft, ChevronRight, Download, Share2, Star } from '@/components/icons';
import type { JointProgress, SessionLogEntry, WeeklyProgressReport } from '@/lib/rehab/weeklyProgress';
import type { ExerciseProgressReport } from '@/lib/rehab/exerciseProgress';
import { ExerciseComparison } from './exerciseComparison';

const TEAL = '#10806C';
const TEAL_HOVER = '#0B6B5A';
const TEAL_SOFT = '#E3F3EF';
const GREEN = '#1D8A4A';
const GREEN_BG = '#E6F6EC';
const AMBER = '#B8660B';
const AMBER_BG = '#FDF1E3';
const BLUE = '#2A6FBF';
const BLUE_BG = '#E7F0FB';
const SHELF = '#F7F9F8';
const CONTROL = '#D5DCDA';

const fmtDeg = (v: number | null) => (v == null ? '—' : `${Math.round(v * 10) / 10}°`);
const round1 = (v: number) => Math.round(v * 10) / 10;

const weekRangeLabel = (startIso: string, endIso: string) => {
  const start = new Date(startIso);
  const end = new Date(new Date(endIso).getTime() - 1);
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(start)} – ${fmt(end)}`;
};

/* ---------- small shared pieces ---------- */

function DeltaPill({ deg, pct, compact }: { deg: number | null; pct: number | null; compact?: boolean }) {
  if (deg == null) {
    return <span style={{ fontSize: '0.78rem', color: MUTED }}>No prior reading</span>;
  }
  const up = deg >= 0;
  const bg = up ? GREEN_BG : AMBER_BG;
  const fg = up ? GREEN : AMBER;
  return (
    <span
      className="inline-flex items-center gap-1 font-bold"
      style={{ fontSize: '0.78rem', padding: '2px 8px', borderRadius: 999, background: bg, color: fg, width: 'fit-content' }}
    >
      {up ? '▲' : '▼'} {up ? '+' : ''}
      {round1(deg)}°{!compact && pct != null ? ` (${up ? '+' : ''}${Math.round(pct)}%)` : ''}
    </span>
  );
}

/** The stat row's four cards: a label + icon badge, the headline value, and a delta pill underneath. */
function StatTile({
  label,
  icon: Icon,
  iconBg,
  iconFg,
  value,
  unit,
  pill,
}: {
  label: string;
  icon: React.ComponentType<{ size?: number }>;
  iconBg: string;
  iconFg: string;
  value: React.ReactNode;
  unit?: string;
  pill: React.ReactNode;
}) {
  return (
    <div
      className="flex flex-col gap-2.5"
      style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 12, padding: '16px 18px' }}
    >
      <div className="flex items-center justify-between">
        <span
          className="font-semibold uppercase"
          style={{ fontSize: '0.78rem', color: MUTED, letterSpacing: '0.04em' }}
        >
          {label}
        </span>
        <span
          className="flex items-center justify-center shrink-0"
          style={{ width: 34, height: 34, borderRadius: 9, background: iconBg, color: iconFg }}
        >
          <Icon size={16} />
        </span>
      </div>
      <div className="font-bold" style={{ fontSize: '1.65rem', letterSpacing: '-0.02em', lineHeight: 1, color: INK }}>
        {value}
        {unit && (
          <small className="font-semibold" style={{ fontSize: '0.95rem', color: MUTED }}>
            {' '}
            {unit}
          </small>
        )}
      </div>
      {pill}
    </div>
  );
}

function FlatPill({ children }: { children: React.ReactNode }) {
  return (
    <span
      className="font-bold"
      style={{ fontSize: '0.78rem', padding: '2px 8px', borderRadius: 999, background: SHELF, color: MUTED, width: 'fit-content' }}
    >
      {children}
    </span>
  );
}

/* ---------- gauge + trend ---------- */

/** How many weeks back a joint's comparison looks - the "Compare to" toggle's value. */
type CompareWeeks = 1 | 2;

/**
 * The peak `weeksAgo` weeks before the report's week, read off the same
 * `trend` array the trend chart draws: its own week is the trend's last
 * point, since the trend runs oldest first and ends on the report's week.
 */
function weekAgoDeg(trend: WeeklyProgressReport['trend'], key: string, weeksAgo: number): number | null {
  return trend[trend.length - 1 - weeksAgo]?.joints[key] ?? null;
}

/** A joint's figures against whichever week the "Compare to" toggle picked. */
interface JointComparison {
  key: string;
  label: string;
  sessionsThisWeek: number;
  thisWeekMaxDeg: number | null;
  comparisonDeg: number | null;
  deltaDeg: number | null;
  deltaPct: number | null;
}

function compareJoints(
  joints: JointProgress[],
  trend: WeeklyProgressReport['trend'],
  weeksAgo: CompareWeeks
): JointComparison[] {
  return joints.map((j) => {
    const comparisonDeg = weekAgoDeg(trend, j.key, weeksAgo);
    const deltaDeg = j.thisWeekMaxDeg != null && comparisonDeg != null ? j.thisWeekMaxDeg - comparisonDeg : null;
    const deltaPct = deltaDeg != null && comparisonDeg ? (deltaDeg / comparisonDeg) * 100 : null;
    return {
      key: j.key,
      label: j.label,
      sessionsThisWeek: j.sessionsThisWeek,
      thisWeekMaxDeg: j.thisWeekMaxDeg,
      comparisonDeg,
      deltaDeg,
      deltaPct,
    };
  });
}

const compareLabel = (weeksAgo: CompareWeeks) => (weeksAgo === 1 ? 'last week' : '2 weeks ago');

/** A semicircle gauge: the comparison week's peak as a tick, this week's peak as the filled arc. */
function JointGauge({ joint, weeksAgo }: { joint: JointComparison; weeksAgo: CompareWeeks }) {
  const cx = 110;
  const cy = 112;
  const r = 92;
  const scaleMax = Math.max(joint.thisWeekMaxDeg ?? 0, joint.comparisonDeg ?? 0, 10) * 1.15;

  const polar = (radius: number, frac: number) => {
    const a = (180 * frac - 180) * (Math.PI / 180);
    return { x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) };
  };
  const arcPath = (radius: number, fracEnd: number) => {
    const p0 = polar(radius, 0);
    const p1 = polar(radius, fracEnd);
    const large = fracEnd > 1 ? 1 : 0;
    return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} A ${radius} ${radius} 0 ${large} 1 ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  };

  const currFrac = joint.thisWeekMaxDeg != null ? Math.min(1, joint.thisWeekMaxDeg / scaleMax) : 0;
  const comparisonFrac = joint.comparisonDeg != null ? Math.min(1, joint.comparisonDeg / scaleMax) : null;

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative shrink-0" style={{ width: 220, height: 140 }}>
        <svg viewBox="0 0 220 130" width={220} height={130}>
          <path d={arcPath(r, 1)} fill="none" stroke={CONTROL} strokeWidth={14} strokeLinecap="round" />
          {joint.thisWeekMaxDeg != null && (
            <path d={arcPath(r, currFrac)} fill="none" stroke={TEAL} strokeWidth={14} strokeLinecap="round" />
          )}
          {comparisonFrac != null && (
            <line
              x1={polar(r, comparisonFrac).x}
              y1={polar(r, comparisonFrac).y}
              x2={polar(r - 20, comparisonFrac).x}
              y2={polar(r - 20, comparisonFrac).y}
              stroke={MUTED}
              strokeWidth={3}
              strokeLinecap="round"
            />
          )}
        </svg>
        <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 text-center">
          <span className="font-extrabold" style={{ fontSize: '2rem', color: INK }}>
            {joint.thisWeekMaxDeg != null ? Math.round(joint.thisWeekMaxDeg) : '—'}
          </span>
          <span className="font-semibold" style={{ fontSize: '1rem', color: MUTED }}>
            &deg;
          </span>
          <div style={{ fontSize: '0.72rem', color: MUTED, fontWeight: 600 }}>peak this week</div>
        </div>
      </div>
      <div className="flex min-w-45 flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2.5" style={{ fontSize: '0.84rem' }}>
          <span className="flex items-center text-sr-body">
            <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full" style={{ background: CONTROL }} />
            {weeksAgo === 1 ? 'Last week peak' : '2 weeks ago peak'}
          </span>
          <span className="font-bold text-sr-ink">{fmtDeg(joint.comparisonDeg)}</span>
        </div>
        <div className="flex items-center justify-between gap-2.5" style={{ fontSize: '0.84rem' }}>
          <span className="flex items-center text-sr-body">
            <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full" style={{ background: TEAL }} />
            This week peak
          </span>
          <span className="font-bold text-sr-ink">{fmtDeg(joint.thisWeekMaxDeg)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <DeltaPill deg={joint.deltaDeg} pct={joint.deltaPct} />
          <span style={{ fontSize: '0.72rem', color: MUTED }}>vs {compareLabel(weeksAgo)}</span>
        </div>
      </div>
    </div>
  );
}

function JointTrendChart({ trend, jointKey }: { trend: WeeklyProgressReport['trend']; jointKey: string }) {
  const gradientId = useMemo(() => `trendFill-${Math.random().toString(36).slice(2)}`, []);
  const points = trend.map((t) => ({ weekStart: t.weekStart, v: t.joints[jointKey] ?? null }));
  const known = points.filter((p) => p.v != null) as { weekStart: string; v: number }[];
  if (known.length < 2) {
    return (
      <div className="flex items-center justify-center" style={{ height: 160, color: MUTED, fontSize: '0.85rem' }}>
        Not enough weeks of data yet for a trend.
      </div>
    );
  }

  const w = 560;
  const h = 160;
  const padL = 34;
  const padR = 14;
  const padT = 18;
  const padB = 26;
  const values = known.map((p) => p.v);
  const min = Math.min(...values) * 0.95;
  const max = Math.max(...values) * 1.05;
  const x = (i: number) => padL + ((w - padL - padR) * i) / (points.length - 1);
  const y = (v: number) => h - padB - ((h - padT - padB) * (v - min)) / (max - min || 1);

  const segments: { coords: string[]; indices: number[] }[] = [];
  let current: string[] = [];
  let currentIdx: number[] = [];
  points.forEach((p, i) => {
    if (p.v == null) {
      if (current.length > 1) segments.push({ coords: current, indices: currentIdx });
      current = [];
      currentIdx = [];
      return;
    }
    current.push(`${x(i)},${y(p.v).toFixed(1)}`);
    currentIdx.push(i);
  });
  if (current.length > 1) segments.push({ coords: current, indices: currentIdx });

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={160}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={TEAL} stopOpacity={0.18} />
          <stop offset="100%" stopColor={TEAL} stopOpacity={0} />
        </linearGradient>
      </defs>
      {[0, 1, 2].map((g) => {
        const gy = padT + ((h - padT - padB) * g) / 2;
        return <line key={g} x1={padL} y1={gy} x2={w - padR} y2={gy} stroke={BORDER} strokeWidth={1} />;
      })}
      {segments.map((seg, i) => {
        const last = seg.indices[seg.indices.length - 1];
        const first = seg.indices[0];
        const area = `M ${seg.coords.join(' L ')} L ${x(last)},${h - padB} L ${x(first)},${h - padB} Z`;
        return (
          <g key={i}>
            <path d={area} fill={`url(#${gradientId})`} />
            <path d={`M ${seg.coords.join(' L ')}`} fill="none" stroke={TEAL} strokeWidth={2.5} />
          </g>
        );
      })}
      {points.map((p, i) =>
        p.v == null ? null : (
          <g key={i}>
            <circle
              cx={x(i)}
              cy={y(p.v)}
              r={i === points.length - 1 ? 5 : 3.5}
              fill={i === points.length - 1 ? TEAL : '#fff'}
              stroke={TEAL}
              strokeWidth={2}
            />
            <text x={x(i)} y={y(p.v) - 10} textAnchor="middle" fontSize={11} fontWeight={700} fill={INK}>
              {Math.round(p.v)}&deg;
            </text>
          </g>
        )
      )}
      {points.map((p, i) => (
        <text key={`lbl-${i}`} x={x(i)} y={h - 8} textAnchor="middle" fontSize={10} fill={MUTED}>
          {new Date(p.weekStart).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
        </text>
      ))}
    </svg>
  );
}

/* ---------- coach's note ---------- */

function CoachNote({
  bestJoint,
  attentionJoint,
  weeksAgo,
}: {
  bestJoint: JointComparison | null;
  attentionJoint: JointComparison | null;
  weeksAgo: CompareWeeks;
}) {
  const sentences: string[] = [];
  if (bestJoint?.deltaDeg != null) {
    const pct = bestJoint.deltaPct != null ? ` (${bestJoint.deltaPct >= 0 ? '+' : ''}${Math.round(bestJoint.deltaPct)}%)` : '';
    sentences.push(
      `Great progress on ${bestJoint.label.toLowerCase()} — up ${round1(Math.abs(bestJoint.deltaDeg))}°${pct} vs ${compareLabel(weeksAgo)}.`
    );
  }
  if (attentionJoint?.deltaDeg != null) {
    sentences.push(
      `${attentionJoint.label} dipped by ${round1(Math.abs(attentionJoint.deltaDeg))}° — worth a closer look at that exercise's form.`
    );
  }
  if (!sentences.length) return null;

  return (
    <div
      className="flex gap-3 items-start"
      style={{ background: TEAL_SOFT, border: '1px solid #CFE8E1', borderRadius: 12, padding: '14px 16px' }}
    >
      <span
        className="flex items-center justify-center shrink-0"
        style={{ width: 30, height: 30, borderRadius: 8, background: TEAL, color: '#fff' }}
      >
        <Star size={15} filled />
      </span>
      <p style={{ fontSize: '0.84rem', color: '#3F4745', lineHeight: 1.45, margin: 0 }}>
        <b style={{ color: INK }}>Coach&apos;s note: </b>
        {sentences.join(' ')}
      </p>
    </div>
  );
}

/* ---------- week switcher + actions ---------- */

function WeekSwitch({
  report,
  onNavigate,
  busy,
}: {
  report: WeeklyProgressReport;
  onNavigate: (dir: -1 | 1) => void;
  busy: boolean;
}) {
  return (
    <div
      className="flex items-center gap-2.5"
      style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 10, padding: '6px 8px' }}
    >
      <button
        type="button"
        aria-label="Previous week"
        disabled={busy}
        onClick={() => onNavigate(-1)}
        className="flex items-center justify-center disabled:opacity-40"
        style={{ width: 28, height: 28, borderRadius: 8, border: `1px solid ${BORDER}`, background: SHELF, color: '#3F4745' }}
      >
        <ChevronLeft size={15} />
      </button>
      <div className="text-center" style={{ fontSize: '0.88rem', fontWeight: 600, color: INK, minWidth: 150, padding: '0 4px' }}>
        {weekRangeLabel(report.weekStart, report.weekEnd)}
        <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 500, color: MUTED, marginTop: 1 }}>
          vs {weekRangeLabel(report.prevWeekStart, report.weekStart)}
        </span>
      </div>
      <button
        type="button"
        aria-label="Next week"
        disabled={busy}
        onClick={() => onNavigate(1)}
        className="flex items-center justify-center disabled:opacity-40"
        style={{ width: 28, height: 28, borderRadius: 8, border: `1px solid ${BORDER}`, background: SHELF, color: '#3F4745' }}
      >
        <ChevronRight size={15} />
      </button>
    </div>
  );
}

/** Toggles whether every comparison on the page runs against last week or the week before that. */
function CompareToggle({ value, onChange }: { value: CompareWeeks; onChange: (v: CompareWeeks) => void }) {
  const option = (v: CompareWeeks, label: string) => (
    <button
      type="button"
      onClick={() => onChange(v)}
      className="rounded-full font-semibold transition-colors"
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
    <div
      className="flex items-center gap-1.5"
      style={{ background: SHELF, border: `1px solid ${BORDER}`, borderRadius: 10, padding: 4 }}
    >
      <span className="pl-1.5 font-semibold" style={{ fontSize: '0.78rem', color: MUTED }}>
        Compare to
      </span>
      {option(1, 'Last week')}
      {option(2, '2 weeks ago')}
    </div>
  );
}

/* ---------- the page ---------- */

export function WeeklyProgressView({
  patientName,
  report,
  exerciseReport,
  embedded = false,
  onNavigateWeek,
  navigating = false,
  onShareWithPatient,
}: {
  patientName: string;
  report: WeeklyProgressReport;
  /** The per-exercise "latest vs Day 0 / vs previous session" section; omitted where the caller has not fetched it. */
  exerciseReport?: ExerciseProgressReport;
  /** Dropped into a page that already has its own header (the patient detail page's tab). */
  embedded?: boolean;
  /** Lets the caller swap in another week's report - both the patient's own page and the physio's embedded tab supply this. */
  onNavigateWeek?: (dir: -1 | 1) => void;
  navigating?: boolean;
  /**
   * Present only on the physio's embedded tab: sends the summary straight
   * into the physio's message channel with this patient, instead of the
   * patient's own page sharing a link to their phone or clipboard.
   */
  onShareWithPatient?: (text: string) => Promise<{ ok: boolean; message: string }>;
}) {
  const [selected, setSelected] = useState(report.bestJoint?.key ?? report.joints[0]?.key ?? '');
  const [weeksAgo, setWeeksAgo] = useState<CompareWeeks>(1);

  const comparisons = useMemo(() => compareJoints(report.joints, report.trend, weeksAgo), [report.joints, report.trend, weeksAgo]);
  const joint = comparisons.find((j) => j.key === selected) ?? comparisons[0];

  const { avgDeltaDeg, bestJoint, attentionJoint } = useMemo(() => {
    const withDelta = comparisons.filter((j): j is JointComparison & { deltaDeg: number } => j.deltaDeg != null);
    const avg = withDelta.length ? withDelta.reduce((sum, j) => sum + j.deltaDeg, 0) / withDelta.length : null;
    const best = withDelta.length ? withDelta.reduce((a, b) => (b.deltaDeg > a.deltaDeg ? b : a)) : null;
    const attentionCandidates = withDelta.filter((j) => j.deltaDeg < 0);
    const attention = attentionCandidates.length ? attentionCandidates.reduce((a, b) => (b.deltaDeg < a.deltaDeg ? b : a)) : null;
    return { avgDeltaDeg: avg, bestJoint: best, attentionJoint: attention };
  }, [comparisons]);

  const sessionDelta = report.sessionsThisWeek - report.sessionsPrevWeek;
  const jointByLabel = useMemo(() => new Map(comparisons.map((j) => [j.label, j])), [comparisons]);

  const [sharing, setSharing] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  /** The message text, whichever way it gets shared - built from the figures the stat cards show. */
  const summaryText = useMemo(() => {
    const lines = [`Weekly progress report, ${weekRangeLabel(report.weekStart, report.weekEnd)}.`];
    if (avgDeltaDeg != null) {
      lines.push(`Avg. ROM gain: ${avgDeltaDeg >= 0 ? '+' : ''}${round1(avgDeltaDeg)}° per joint vs ${compareLabel(weeksAgo)}.`);
    }
    if (bestJoint?.deltaDeg != null) {
      lines.push(`Best improving joint: ${bestJoint.label} (${bestJoint.deltaDeg >= 0 ? '+' : ''}${round1(bestJoint.deltaDeg)}°).`);
    }
    if (attentionJoint?.deltaDeg != null) {
      lines.push(`Needs attention: ${attentionJoint.label} (${round1(attentionJoint.deltaDeg)}°).`);
    }
    lines.push(`${report.sessionsThisWeek} session${report.sessionsThisWeek === 1 ? '' : 's'} recorded this week.`);
    return lines.join(' ');
  }, [report, avgDeltaDeg, bestJoint, attentionJoint, weeksAgo]);

  const share = async () => {
    if (onShareWithPatient) {
      setSharing(true);
      try {
        const result = await onShareWithPatient(summaryText);
        setToast(result.message);
      } catch {
        setToast('Could not send the message. Please try again.');
      } finally {
        setSharing(false);
      }
      return;
    }

    const nav = navigator as Navigator & { share?: (data: { title?: string; text?: string; url?: string }) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: 'Weekly Progress Report', text: summaryText, url: window.location.href });
        return;
      } catch {
        // Cancelled or unsupported - fall through to the clipboard.
      }
    }
    try {
      await navigator.clipboard.writeText(`${summaryText} ${window.location.href}`);
      setToast('Copied to clipboard.');
    } catch {
      // Clipboard access can be denied; nothing further to do about it here.
    }
  };

  const columns: Column<SessionLogEntry>[] = useMemo(
    () => [
      {
        key: 'date',
        label: 'Date',
        render: (r) => new Date(r.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
      },
      { key: 'exerciseName', label: 'Exercise' },
      { key: 'jointLabel', label: 'Joint' },
      {
        key: 'peakAngleDeg',
        label: 'Peak angle',
        render: (r) => {
          const scale = jointByLabel.get(r.jointLabel)?.thisWeekMaxDeg;
          const pct = r.peakAngleDeg != null && scale ? Math.min(100, Math.round((r.peakAngleDeg / scale) * 100)) : 0;
          return (
            <span className="inline-flex items-center">
              <span
                className="inline-block overflow-hidden shrink-0"
                style={{ width: 72, height: 6, borderRadius: 999, background: CONTROL, marginRight: 8 }}
              >
                <span className="block h-full" style={{ width: `${pct}%`, borderRadius: 999, background: TEAL }} />
              </span>
              {fmtDeg(r.peakAngleDeg)}
            </span>
          );
        },
      },
      {
        key: 'painScore',
        label: 'Pain score',
        render: (r) => (r.painScore == null ? '—' : `${r.painScore} / 10`),
      },
      {
        key: 'sessionId',
        label: `vs ${compareLabel(weeksAgo)}`,
        render: (r) => {
          const j = jointByLabel.get(r.jointLabel);
          return j?.deltaDeg != null ? <DeltaPill deg={j.deltaDeg} pct={null} compact /> : <span style={{ color: MUTED }}>—</span>;
        },
      },
    ],
    [jointByLabel, weeksAgo]
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        {!embedded ? (
          <div>
            <h1 className="font-bold" style={{ fontSize: '1.5rem', letterSpacing: '-0.01em', margin: '0 0 4px', color: INK }}>
              Weekly Progress Report
            </h1>
            <p style={{ margin: 0, color: MUTED, fontSize: '0.9rem' }}>{patientName}</p>
          </div>
        ) : (
          <p style={{ margin: 0, color: MUTED, fontSize: '0.9rem' }}>
            {weekRangeLabel(report.weekStart, report.weekEnd)} vs {weekRangeLabel(report.prevWeekStart, report.weekStart)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <CompareToggle value={weeksAgo} onChange={setWeeksAgo} />
          {onNavigateWeek && <WeekSwitch report={report} onNavigate={onNavigateWeek} busy={navigating} />}
          <button
            type="button"
            onClick={share}
            disabled={sharing}
            className="inline-flex items-center gap-1.5 font-semibold disabled:opacity-60"
            style={{ fontSize: '0.84rem', padding: '8px 14px', borderRadius: 8, border: `1px solid ${CONTROL}`, background: '#fff', color: '#3F4745' }}
          >
            <Share2 size={14} /> {onShareWithPatient ? (sharing ? 'Sending…' : 'Share with patient') : 'Share with therapist'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 font-semibold"
            style={{ fontSize: '0.84rem', padding: '8px 14px', borderRadius: 8, border: '1px solid transparent', background: TEAL, color: '#fff' }}
            onMouseEnter={(e) => (e.currentTarget.style.background = TEAL_HOVER)}
            onMouseLeave={(e) => (e.currentTarget.style.background = TEAL)}
          >
            <Download size={14} /> Download PDF
          </button>
        </div>
      </div>

      <div className="mb-4 grid gap-3.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
        <StatTile
          label="Avg. ROM gain"
          icon={() => <span style={{ fontSize: 15 }}>▲</span>}
          iconBg={GREEN_BG}
          iconFg={GREEN}
          value={avgDeltaDeg == null ? 'No data yet' : `${avgDeltaDeg >= 0 ? '+' : ''}${round1(avgDeltaDeg)}`}
          unit={avgDeltaDeg == null ? undefined : '° / joint'}
          pill={
            avgDeltaDeg != null ? (
              <span
                className="inline-flex w-fit items-center gap-1 font-bold"
                style={{ fontSize: '0.78rem', padding: '2px 8px', borderRadius: 999, background: avgDeltaDeg >= 0 ? GREEN_BG : AMBER_BG, color: avgDeltaDeg >= 0 ? GREEN : AMBER }}
              >
                {avgDeltaDeg >= 0 ? '▲' : '▼'} vs {compareLabel(weeksAgo)}
              </span>
            ) : (
              <FlatPill>No data yet</FlatPill>
            )
          }
        />
        <StatTile
          label="Best improving joint"
          icon={() => <span style={{ fontSize: 13 }}>●</span>}
          iconBg={TEAL_SOFT}
          iconFg={TEAL}
          value={<span style={{ fontSize: '1.3rem' }}>{bestJoint?.label ?? '—'}</span>}
          pill={
            bestJoint?.deltaDeg != null ? (
              <DeltaPill deg={bestJoint.deltaDeg} pct={null} compact />
            ) : (
              <FlatPill>Nothing yet</FlatPill>
            )
          }
        />
        <StatTile
          label="Sessions this week"
          icon={() => <span style={{ fontSize: 14 }}>✓</span>}
          iconBg={BLUE_BG}
          iconFg={BLUE}
          value={report.sessionsThisWeek}
          pill={<FlatPill>{`${sessionDelta >= 0 ? '+' : ''}${sessionDelta} vs last week (${report.sessionsPrevWeek})`}</FlatPill>}
        />
        <StatTile
          label="Needs attention"
          icon={() => <span style={{ fontSize: 14 }}>!</span>}
          iconBg={AMBER_BG}
          iconFg={AMBER}
          value={<span style={{ fontSize: '1.3rem' }}>{attentionJoint?.label ?? 'Nothing flagged'}</span>}
          pill={
            attentionJoint?.deltaDeg != null ? (
              <DeltaPill deg={attentionJoint.deltaDeg} pct={null} compact />
            ) : (
              <FlatPill>Nothing flagged</FlatPill>
            )
          }
        />
      </div>

      {comparisons.length === 0 ? (
        <div
          className="text-center"
          style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 14, padding: '2.5rem 1.25rem', color: MUTED, fontSize: '0.88rem' }}
        >
          No joint-angle readings yet. Once a recorded session finishes processing, its ROM readings will show up here.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_1fr]">
          <div style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 14, padding: '18px 20px' }}>
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h2 className="font-bold" style={{ fontSize: '1rem', margin: 0, color: INK }}>
                  Range of motion — by joint
                </h2>
                <p style={{ fontSize: '0.8rem', color: MUTED, margin: '2px 0 0' }}>
                  Peak angle reached this week vs. {compareLabel(weeksAgo)}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {comparisons.map((j) => (
                  <button
                    key={j.key}
                    type="button"
                    onClick={() => setSelected(j.key)}
                    className="rounded-full font-semibold transition-colors"
                    style={{
                      fontSize: '0.8rem',
                      padding: '7px 13px',
                      border: `1px solid ${j.key === joint?.key ? TEAL : BORDER}`,
                      background: j.key === joint?.key ? TEAL : SHELF,
                      color: j.key === joint?.key ? '#fff' : '#3F4745',
                    }}
                  >
                    {j.label}
                  </button>
                ))}
              </div>
            </div>

            {joint && <JointGauge joint={joint} weeksAgo={weeksAgo} />}

            <p className="mb-1.5 mt-4.5" style={{ fontSize: '0.8rem', color: MUTED }}>
              6-week trend — peak angle per week
            </p>
            {joint && <JointTrendChart trend={report.trend} jointKey={joint.key} />}
          </div>

          <div className="flex flex-col gap-4">
            <div style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 14, padding: '18px 20px' }}>
              <div className="mb-3.5">
                <h2 className="font-bold" style={{ fontSize: '1rem', margin: 0, color: INK }}>
                  All joints this week
                </h2>
                <p style={{ fontSize: '0.8rem', color: MUTED, margin: '2px 0 0' }}>
                  Week of {weekRangeLabel(report.weekStart, report.weekEnd)} vs {compareLabel(weeksAgo)}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                {comparisons.map((j) => (
                  <div
                    key={j.key}
                    className="grid items-center gap-2.5"
                    style={{
                      gridTemplateColumns: '28px 1fr auto',
                      padding: '11px 12px',
                      border: `1px solid ${BORDER}`,
                      borderRadius: 10,
                      background: SHELF,
                    }}
                  >
                    <span
                      className="flex items-center justify-center font-bold"
                      style={{ width: 28, height: 28, borderRadius: 8, background: TEAL_SOFT, color: TEAL, fontSize: '0.8rem' }}
                    >
                      {j.label.charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <div className="font-semibold" style={{ fontSize: '0.86rem', color: INK }}>
                        {j.label}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: MUTED }}>
                        {j.sessionsThisWeek} session{j.sessionsThisWeek === 1 ? '' : 's'} logged
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="flex items-start justify-end gap-4">
                        <div>
                          <div style={{ fontSize: '0.68rem', color: MUTED, fontWeight: 600 }}>
                            {weeksAgo === 1 ? 'Last week' : '2 wks ago'}
                          </div>
                          <div className="font-bold" style={{ fontSize: '0.92rem', color: INK }}>
                            {fmtDeg(j.comparisonDeg)}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.68rem', color: MUTED, fontWeight: 600 }}>This week</div>
                          <div className="font-bold" style={{ fontSize: '0.92rem', color: TEAL }}>
                            {fmtDeg(j.thisWeekMaxDeg)}
                          </div>
                        </div>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-end gap-1.5">
                        <DeltaPill deg={j.deltaDeg} pct={null} compact />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <CoachNote bestJoint={bestJoint} attentionJoint={attentionJoint} weeksAgo={weeksAgo} />
          </div>
        </div>
      )}

      {exerciseReport && (
        <div className="mt-4">
          <ExerciseComparison report={exerciseReport} />
        </div>
      )}

      <div className="mt-4">
        <DataTable
          title="Session log — this week"
          columns={columns}
          rows={report.sessionLog}
          searchPlaceholder="Search exercises..."
          emptyMessage="No sessions recorded this week yet."
        />
      </div>

      {toast && (
        <div
          className="fixed top-6 right-6 px-4 py-3 rounded-lg shadow-lg z-50 text-white"
          style={{ background: TEAL }}
        >
          {toast}
        </div>
      )}
    </>
  );
}
