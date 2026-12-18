/**
 * Session Details drawer
 *
 * The portal's session slide-over: the three summary cards (load, exercises,
 * timing), the per-exercise breakdown, session feedback, and the View Motion
 * handoff into the replay. Charts are hand-rolled SVG/flex — the portal reached
 * for recharts, which this project doesn't carry.
 *
 * Wears the replay's palette (`.motion-tokens`, motion.css) so opening the
 * replay from here is not a change of product. Status stays red/amber/green
 * through the clinical tokens; the brand teal is kept for actions.
 */

'use client';

import React from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle,
  Clock,
  Dumbbell,
  MessageSquare,
  Play,
  User,
  X,
} from '@/components/icons';
import { INTENSITY, fmtDay, fmtTime, type Session, type SessionExercise } from '@/lib/sessions/model';
import { positionLabel } from '@/lib/rehab/positions';
import './motion.css';

const devColor = (dev: number) =>
  dev > 10 ? 'var(--critical)' : dev < -10 ? 'var(--caution)' : 'var(--pass)';

/** Surface, border and text for a status, as the clinical tokens define them. */
const WASH = {
  pass: { background: 'var(--pass-wash)', color: 'var(--pass)', border: '1px solid var(--pass-line)' },
  caution: { background: 'var(--caution-wash)', color: 'var(--caution)', border: '1px solid var(--caution-line)' },
  critical: { background: 'var(--critical-wash)', color: 'var(--critical)', border: '1px solid var(--critical-line)' },
} as const;

type Tone = keyof typeof WASH;

const CARD: React.CSSProperties = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--r)',
  boxShadow: 'var(--shadow-sm)',
};

const LABEL: React.CSSProperties = {
  fontSize: 9.5,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '.07em',
  color: 'var(--ink-4)',
};

function CardHead({ icon, title, subtitle }: { icon: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <span
        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
        style={{ background: 'var(--brand-wash)', color: 'var(--brand)' }}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <h4 className="text-[12.5px] font-semibold" style={{ color: 'var(--ink)' }}>
          {title}
        </h4>
        <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
          {subtitle}
        </p>
      </div>
    </div>
  );
}

function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span
      className="px-2 py-0.5 text-[10.5px] font-semibold rounded-full inline-flex items-center gap-1"
      style={WASH[tone]}
    >
      {children}
    </span>
  );
}

function LoadCard({ s }: { s: Session }) {
  const scale = Math.max(1, s.plannedLoad, s.executedLoad) * 1.1;
  const bars = [
    { name: 'Planned', value: s.plannedLoad, color: 'var(--border-2)' },
    { name: 'Executed', value: s.executedLoad, color: devColor(s.loadDev) },
  ];
  const tone: Tone = s.loadDev > 10 ? 'critical' : s.loadDev < -10 ? 'caution' : 'pass';

  return (
    <div className="p-4" style={CARD}>
      <CardHead icon={<Activity size={16} />} title="Load Comparison" subtitle="Planned vs Executed reps" />
      <div className="h-20 mb-3 flex flex-col justify-center gap-2">
        {bars.map((b) => (
          <span key={b.name} className="block h-[22px] w-full">
            <span
              className="block h-full rounded-r"
              style={{ width: `${Math.max(2, (b.value / scale) * 100)}%`, backgroundColor: b.color }}
            />
          </span>
        ))}
      </div>
      <div className="flex items-center justify-between text-[12px]" style={{ color: 'var(--ink-2)' }}>
        <span>
          Planned: <strong style={{ color: 'var(--ink)' }}>{s.plannedLoad}</strong>
        </span>
        <span>
          Executed: <strong style={{ color: 'var(--ink)' }}>{s.executedLoad}</strong>
        </span>
      </div>
      <div className="mt-3 px-3 py-2 rounded-lg text-center" style={WASH[tone]}>
        <span className="text-[18px] font-bold tabular-nums">
          {s.loadDev > 0 ? '+' : ''}
          {s.loadDev}%
        </span>
        <span className="text-[11px] ml-1">deviation</span>
      </div>
    </div>
  );
}

function ExercisesCard({ s }: { s: Session }) {
  const pct = s.completionPct;
  const tone: Tone = pct >= 90 ? 'pass' : pct >= 70 ? 'caution' : 'critical';

  return (
    <div className="p-4" style={CARD}>
      <CardHead icon={<Dumbbell size={16} />} title="Exercises" subtitle="Completed vs Planned" />
      <div className="h-4 rounded-full overflow-hidden mb-4" style={{ background: 'var(--surface-3)' }}>
        <div
          className="h-full transition-all duration-500"
          style={{ width: `${pct}%`, background: WASH[tone].color }}
        />
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg p-2" style={{ background: 'var(--surface-2)' }}>
          <p className="text-[17px] font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
            {s.completedEx}/{s.totalEx}
          </p>
          <p style={LABEL}>Exercises</p>
        </div>
        <div className="rounded-lg p-2" style={{ background: 'var(--surface-2)' }}>
          <p className="text-[17px] font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
            {s.completedSets}/{s.totalSets}
          </p>
          <p style={LABEL}>Sets</p>
        </div>
        <div className="rounded-lg p-2" style={WASH[tone]}>
          <p className="text-[17px] font-bold tabular-nums">{pct}%</p>
          <p style={{ ...LABEL, color: 'inherit', opacity: 0.75 }}>Rate</p>
        </div>
      </div>
    </div>
  );
}

function TimingCard({ s }: { s: Session }) {
  const row = (label: string, value: string) => (
    <div className="flex items-center gap-3">
      <span className="w-14 shrink-0" style={{ ...LABEL, textTransform: 'none', fontSize: 11, fontWeight: 500, color: 'var(--ink-3)' }}>
        {label}
      </span>
      <div
        className="flex-1 h-7 rounded flex items-center px-2 text-[11.5px] font-medium"
        style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }}
      >
        {value}
      </div>
    </div>
  );

  return (
    <div className="p-4" style={CARD}>
      <CardHead icon={<Clock size={16} />} title="Session Timing" subtitle="Start / End" />
      <div className="space-y-3">
        {row('Started', fmtTime(s.start))}
        {row('Ended', s.end ? fmtTime(s.end) : 'In progress')}
      </div>
    </div>
  );
}

function ExerciseRow({ ex }: { ex: SessionExercise }) {
  const tone: Tone = ex.pct >= 100 ? 'pass' : ex.pct >= 60 ? 'caution' : 'critical';

  return (
    <div className="px-6 py-3 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <span
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={
            ex.done
              ? { background: 'var(--brand-wash)', color: 'var(--brand)' }
              : { background: 'var(--surface-3)', color: 'var(--ink-4)' }
          }
        >
          {ex.done ? <CheckCircle size={16} /> : <Dumbbell size={16} />}
        </span>
        <div className="min-w-0">
          <p className="text-[12.5px] font-medium truncate" style={{ color: 'var(--ink)' }}>
            {ex.name}
          </p>
          <p className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
            {ex.focus}
            <span className="mx-1.5" style={{ color: 'var(--border-2)' }}>
              •
            </span>
            {ex.setsPlanned} {ex.setsPlanned === 1 ? 'set' : 'sets'} × {ex.repsPerSet} reps
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <div className="text-right hidden sm:block">
          <span className="text-[12px]" style={{ color: 'var(--ink-2)' }}>
            <strong style={{ color: 'var(--ink)' }}>{ex.setsDone}</strong> / {ex.setsPlanned} sets
          </span>
          <span className="block text-[11px]" style={{ color: 'var(--ink-4)' }}>
            {ex.doneReps} / {ex.plannedReps} reps
          </span>
        </div>
        <Pill tone={tone}>{ex.pct}%</Pill>
        {ex.hasMotion && (
          <span
            title={
              ex.facts
                ? `${positionLabel(ex.facts.posture)} — ${ex.takes.length} set${ex.takes.length === 1 ? '' : 's'} on the ${ex.facts.rig === 'mhr' ? 'MHR' : 'SMPL-X'} body`
                : 'Recorded motion'
            }
            className="px-2 py-0.5 text-[10px] font-medium rounded-full"
            style={{ background: 'var(--brand-wash)', color: 'var(--brand)' }}
          >
            {ex.position ? `${ex.position} motion` : 'motion'}
            {ex.takes.length > 1 ? ` ×${ex.takes.length}` : ''}
          </span>
        )}
      </div>
    </div>
  );
}

export default function SessionDetailDrawer({
  session,
  onClose,
  onViewMotion,
}: {
  session: Session;
  onClose: () => void;
  onViewMotion: () => void;
}) {
  return (
    <div className="motion-tokens">
      <div className="fixed inset-0 bg-black/20 z-40" onClick={onClose} />

      <aside
        className="fixed inset-y-0 right-0 w-full max-w-2xl shadow-2xl z-50 flex flex-col"
        style={{ background: 'var(--page)' }}
        role="dialog"
        aria-label="Session details"
      >
        {/* Header */}
        <div
          className="px-6 py-4"
          style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-[19px] font-bold" style={{ color: 'var(--ink)' }}>
                  Session Details
                </h2>
                {session.flagged ? (
                  <Pill tone="critical">
                    <AlertTriangle size={12} />
                    Missed clips
                  </Pill>
                ) : (
                  <Pill tone="pass">
                    <CheckCircle size={12} /> As Planned
                  </Pill>
                )}
              </div>
              <div className="flex items-center gap-4 mt-2 text-[12px]" style={{ color: 'var(--ink-3)' }}>
                <span className="flex items-center gap-1">
                  <Calendar size={16} />
                  {fmtDay(session.start)}
                </span>
                <span className="flex items-center gap-1">
                  <Clock size={16} />
                  {fmtTime(session.start)}
                  {session.end ? ` – ${fmtTime(session.end)}` : ''}
                </span>
              </div>
            </div>
            <button onClick={onClose} aria-label="Close" className="m-tool">
              <X size={18} />
            </button>
          </div>

          <div
            className="flex flex-wrap items-center gap-4 mt-4 p-3 rounded-lg"
            style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
          >
            <div className="flex items-center gap-2">
              <span style={LABEL}>Program</span>
              <span
                className="px-2 py-0.5 text-[11px] font-medium rounded-full"
                style={{ background: 'var(--surface-3)', color: 'var(--ink-2)' }}
              >
                {session.program}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span style={LABEL}>Patient</span>
              <span className="flex items-center gap-1">
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center"
                  style={{ background: 'var(--brand-wash)', color: 'var(--brand)' }}
                >
                  <User size={12} />
                </span>
                <span className="text-[11.5px] font-medium" style={{ color: 'var(--ink-2)' }}>
                  {session.patient}
                </span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span style={LABEL}>Intensity</span>
              <span className={`px-2 py-0.5 text-[11px] font-medium rounded-full ${INTENSITY[session.plannedIntensity].color}`}>
                {INTENSITY[session.plannedIntensity].label}
              </span>
              <span style={{ color: 'var(--ink-4)' }}>→</span>
              <span className={`px-2 py-0.5 text-[11px] font-medium rounded-full ${INTENSITY[session.executedIntensity].color}`}>
                {INTENSITY[session.executedIntensity].label}
              </span>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <LoadCard s={session} />
            <ExercisesCard s={session} />
            <TimingCard s={session} />
          </div>

          <div className="overflow-hidden" style={CARD}>
            <div
              className="px-6 py-4 flex items-center justify-between"
              style={{ borderBottom: '1px solid var(--border)' }}
            >
              <h3 className="text-[15px] font-semibold" style={{ color: 'var(--ink)' }}>
                Exercises
              </h3>
              <span className="text-[11px]" style={{ color: 'var(--ink-4)' }}>
                {session.exercises.length} total
              </span>
            </div>
            <div>
              {session.exercises.length === 0 ? (
                <p className="px-6 py-8 text-center text-[12.5px]" style={{ color: 'var(--ink-4)' }}>
                  No exercises recorded
                </p>
              ) : (
                session.exercises.map((ex, i) => (
                  <div key={ex.id} style={i ? { borderTop: '1px solid var(--surface-3)' } : undefined}>
                    <ExerciseRow ex={ex} />
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="p-6" style={CARD}>
            <h3 className="flex items-center gap-2 text-[15px] font-semibold" style={{ color: 'var(--ink)' }}>
              <MessageSquare size={18} style={{ color: 'var(--ink-4)' }} />
              Session Feedback
            </h3>
            <p className="text-[12.5px] mt-2" style={{ color: 'var(--ink-3)' }}>
              No feedback has been recorded for this session.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div
          className="px-6 py-4 flex items-center justify-between"
          style={{ background: 'var(--surface)', borderTop: '1px solid var(--border)' }}
        >
          <span className="text-[11px]" style={{ color: 'var(--ink-4)' }}>
            Session {session.sessionId}
            {session.modelStatus !== 'done' && (
              <span className="ml-2" style={{ color: 'var(--caution)' }}>
                · motion model {session.modelStatus}
                {session.modelError ? `: ${session.modelError}` : ''}
              </span>
            )}
          </span>
          {session.hasMotion && (
            <button
              onClick={onViewMotion}
              className="flex items-center gap-2 px-4 py-2 text-[12.5px] font-semibold rounded-lg"
              style={{ background: 'var(--brand)', color: '#fff', boxShadow: '0 1px 3px rgba(14,116,144,.4)' }}
            >
              <Play size={16} /> View Motion
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
