'use client';

/**
 * Today's general assessment once it is sent: each exercise with what the
 * patient recorded for it - pain, and the readings the app shows. A recorded
 * exercise opens its session in the patient's Sessions tab.
 */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronRight } from '@/components/icons';
import { cardValueText, loadClipDisplay, unitOf, type ClipDisplay } from '@/lib/sessions/display';
import type { SessionRecord } from '@/lib/sessions/records';
import type { Day0Exercise } from '@/lib/assessments/schema';
import { doseLabel } from './ExercisePick';
import { useRefresh } from './useRefresh';

export const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const painTone = (p: number) =>
  p >= 6
    ? 'border-red-200 bg-red-50 text-red-700'
    : p >= 1
      ? 'border-amber-200 bg-amber-50 text-amber-700'
      : 'border-sr-primary/30 bg-sr-primary-soft text-sr-primary-hover';

/**
 * The sessions that are takes of condition `id`, as both apps count them: one
 * the physio filmed in the clinic only if its Day 0 lists it (`clinic`, its
 * `onboardingSessionIds`); one the patient filmed if it names the condition,
 * or names none - from before sessions named theirs, those count for any
 * condition that day (the patient app's `AssessmentRequest.owns`).
 */
export const takesOf = (records: SessionRecord[], id: string, clinic: string[] = []) =>
  records.filter((r) => (r.inClinic ? clinic.includes(r.sessionId) : !r.assessmentId || r.assessmentId === id));

/** The newest session with takes of this exercise, and those takes. */
export function recordingOf(records: SessionRecord[], exerciseId: string) {
  for (const record of records) {
    const ex = record.exercises.find((e) => e.id === exerciseId && e.clips.length);
    if (ex) return { record, clips: ex.clips };
  }
  return null;
}

/** The first few of a take's readings, as the app prints them. */
function readingsOf(display: ClipDisplay | null | undefined): string[] {
  const seen = new Set<string>();
  return (display?.cards ?? [])
    .filter((c) => c.value != null && c.label && !seen.has(c.label) && seen.add(c.label))
    .slice(0, 3)
    .map((c) => {
      const unit = unitOf(c.unit);
      return `${c.label} ${cardValueText(c)}${unit === '°' ? unit : ` ${unit}`}`;
    });
}

function ResultRow({
  ex,
  patientUid,
  firstName,
  records,
  pain,
  displays,
}: {
  ex: Day0Exercise;
  patientUid: string;
  firstName: string;
  records: SessionRecord[] | null;
  pain: Record<string, number> | null;
  displays: Map<string, ClipDisplay | null>;
}) {
  const recording = records ? recordingOf(records, ex.exerciseId) : null;
  const latest = recording?.clips.at(-1);
  const readings = latest ? readingsOf(displays.get(latest.path)) : [];
  const logged = pain?.[ex.exerciseId] ?? null;
  const status = !records
    ? 'Checking…'
    : !recording
      ? `Waiting for ${firstName}`
      : `Recorded ${clock(recording.record.start)} · ${recording.clips.length} take${recording.clips.length === 1 ? '' : 's'}`;
  const analysing = recording && latest && displays.has(latest.path) && !readings.length;

  const body = (
    <>
      {ex.image && <img src={ex.image} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-white object-contain" />}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <p className="truncate text-sm font-semibold text-sr-ink">{ex.name}</p>
          <span className="shrink-0 text-xs text-sr-muted">{doseLabel(ex)}</span>
        </div>
        <p className={`mt-0.5 text-xs ${recording ? 'text-sr-primary-hover' : 'text-sr-muted'}`}>{status}</p>
        {(readings.length > 0 || analysing) && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {readings.map((r) => (
              <span key={r} className="rounded-md bg-sr-shelf px-2 py-0.5 text-xs font-medium text-sr-body">
                {r}
              </span>
            ))}
            {analysing && <span className="text-xs text-sr-muted">No readings yet</span>}
          </div>
        )}
      </div>
      {logged != null ? (
        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${painTone(logged)}`}>
          Pain {logged}/10
        </span>
      ) : (
        recording && <span className="shrink-0 text-xs text-sr-muted">No pain logged</span>
      )}
      {recording && <ChevronRight size={16} className="shrink-0 text-sr-muted transition-transform group-hover:translate-x-0.5" />}
    </>
  );

  const row = 'flex items-center gap-3 rounded-xl border border-sr-line bg-white p-3';
  if (!recording) return <li className={`${row} opacity-80`}>{body}</li>;
  const href = `/dashboard/physio/patients/${encodeURIComponent(patientUid)}?session=${encodeURIComponent(
    recording.record.id
  )}&exercise=${encodeURIComponent(ex.exerciseId)}`;
  return (
    <li>
      <Link href={href} className={`${row} group transition-colors hover:border-sr-primary/50 hover:bg-sr-primary-soft/40`}>
        {body}
      </Link>
    </li>
  );
}

export default function GeneralAssessmentResults({
  assessmentId,
  clinicSessions,
  patientUid,
  patientName,
  date,
  sent,
  sentAt,
  onLoadRecords,
  onLoadPain,
}: {
  /** The condition whose Day 0 it shows; left out for a general assessment, whose sessions are its own. */
  assessmentId?: string;
  /** That condition's Day 0 `onboardingSessionIds`: its clinic takes. */
  clinicSessions?: string[];
  patientUid: string;
  patientName: string;
  date: string;
  sent: Day0Exercise[];
  sentAt: string | null;
  onLoadRecords: (patientUid: string, date: string) => Promise<{ ok: boolean; records: SessionRecord[] }>;
  onLoadPain: (patientUid: string, date: string) => Promise<{ ok: boolean; pain: Record<string, number> }>;
}) {
  const [records, setRecords] = useState<SessionRecord[] | null>(null);
  const [pain, setPain] = useState<Record<string, number> | null>(null);
  const [displays, setDisplays] = useState<Map<string, ClipDisplay | null>>(() => new Map());
  const firstName = patientName.split(' ')[0] || 'the patient';
  const tick = useRefresh();

  useEffect(() => {
    let cancelled = false;
    onLoadRecords(patientUid, date).then(
      (r) => !cancelled && r.ok && setRecords(assessmentId ? takesOf(r.records, assessmentId, clinicSessions) : r.records)
    );
    onLoadPain(patientUid, date).then((r) => !cancelled && r.ok && setPain(r.pain));
    return () => {
      cancelled = true;
    };
  }, [assessmentId, clinicSessions, patientUid, date, onLoadRecords, onLoadPain, tick]);

  useEffect(() => {
    if (!records) return;
    let cancelled = false;
    const paths = sent.flatMap((ex) => recordingOf(records, ex.exerciseId)?.clips.at(-1)?.path ?? []);
    Promise.all(paths.map(async (p) => [p, await loadClipDisplay(p)] as const)).then(
      (loaded) => !cancelled && setDisplays(new Map(loaded))
    );
    return () => {
      cancelled = true;
    };
  }, [records, sent]);

  const recorded = records ? sent.filter((ex) => recordingOf(records, ex.exerciseId)).length : 0;

  return (
    <div>
      <div className="flex items-center gap-3 rounded-xl bg-sr-primary-soft/60 px-4 py-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sr-primary text-white">
          <CheckCircle2 size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-sr-ink">Sent to {firstName}’s app{sentAt ? ` at ${clock(sentAt)}` : ''}</p>
          <p className="text-xs text-sr-body">
            {records ? `${recorded} of ${sent.length} recorded so far` : 'Checking what has been recorded…'}
            {recorded > 0 && ' · open one to see it in 3D'}
          </p>
        </div>
      </div>
      <ul className="mt-4 space-y-2">
        {sent.map((ex) => (
          <ResultRow
            key={ex.exerciseId}
            ex={ex}
            patientUid={patientUid}
            firstName={firstName}
            records={records}
            pain={pain}
            displays={displays}
          />
        ))}
      </ul>
    </div>
  );
}

