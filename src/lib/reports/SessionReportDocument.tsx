/**
 * Single-session report PDF
 *
 * Renders one `Session` (see @/lib/sessions/model) as a document: the same
 * figures the Sessions tab and replay show for this session - planned vs
 * executed reps per exercise, and the patient's own pain log per take -
 * drawn as PDF vector shapes rather than a screenshot of the replay.
 */

import React from 'react';
import { Document, Page, View, Text, Svg, Rect, StyleSheet } from '@react-pdf/renderer';
import { fmtDay, fmtTime, type Session, type RehabLogEntry } from '@/lib/sessions/model';
import { painRisk } from '@/shared/painRisk';
import type { SessionExerciseImages } from './analysisSections';
import { MovementAnalysisPages } from './MovementAnalysisPages';

export type { SessionExerciseImages };

const GREEN = '#10806C';
const GREEN_SOFT = '#E3F3EF';
const RED = '#C8372D';
const AMBER = '#B8660B';
const INK = '#1A1F1E';
const MUTED = '#6B7572';
const LINE = '#E3E8E6';

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 10, color: INK, fontFamily: 'Helvetica' },
  h1: { fontSize: 18, fontWeight: 700, marginBottom: 2 },
  muted: { color: MUTED, fontSize: 9 },
  section: { marginTop: 18 },
  h2: { fontSize: 12, fontWeight: 700, marginBottom: 8 },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  stat: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 6, padding: 8, backgroundColor: GREEN_SOFT },
  statLabel: { fontSize: 8, color: MUTED },
  statValue: { fontSize: 16, fontWeight: 700, marginTop: 2 },
  table: { marginTop: 8, borderWidth: 1, borderColor: LINE, borderRadius: 4 },
  tr: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: LINE },
  trHead: { flexDirection: 'row', backgroundColor: '#F7F9F8' },
  td: { flex: 1, padding: 6, fontSize: 9 },
  tdHead: { flex: 1, padding: 6, fontSize: 8, color: MUTED, fontWeight: 700 },
  logCard: { borderWidth: 1, borderColor: LINE, borderRadius: 6, padding: 8, marginTop: 6 },
});

function painTone(score: number | null) {
  if (score == null) return MUTED;
  const risk = painRisk({ score, reported: true });
  return risk === 'At risk' ? RED : risk === 'Moderate' ? AMBER : GREEN;
}

/** Reps done vs planned per exercise, as paired bars - the same numbers the exercise table prints. */
function RepsChart({ exercises }: { exercises: Session['exercises'] }) {
  const width = 500;
  const height = 110;
  const padX = 4;
  const max = Math.max(1, ...exercises.flatMap((e) => [e.doneReps, e.plannedReps]));
  const slot = (width - padX * 2) / Math.max(1, exercises.length);
  const barW = Math.min(16, slot * 0.32);

  return (
    <Svg width={width} height={height + 16}>
      {exercises.map((e, i) => {
        const cx = padX + i * slot + slot / 2;
        const doneH = Math.max(1, (e.doneReps / max) * height);
        const plannedH = Math.max(1, (e.plannedReps / max) * height);
        return (
          <React.Fragment key={e.id}>
            <Rect x={cx - barW - 2} y={height - plannedH} width={barW} height={plannedH} fill={LINE} />
            <Rect x={cx + 2} y={height - doneH} width={barW} height={doneH} fill={e.done ? GREEN : AMBER} />
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

function PainLogCard({ exerciseName, log }: { exerciseName: string; log: RehabLogEntry }) {
  return (
    <View style={styles.logCard}>
      <Text style={{ fontSize: 9, fontWeight: 700 }}>{exerciseName}</Text>
      <Text style={{ fontSize: 9, color: painTone(log.painScore), marginTop: 2 }}>
        {log.pain ? (log.painScore != null ? `Pain ${log.painScore}/10` : 'Pain reported, no score') : 'No pain reported'}
      </Text>
      {log.note ? <Text style={{ fontSize: 9, color: MUTED, marginTop: 2 }}>&ldquo;{log.note}&rdquo;</Text> : null}
    </View>
  );
}

export function SessionReportDocument({
  session,
  sessionNumber,
  images = {},
}: {
  session: Session;
  sessionNumber?: number;
  /** Real 3D snapshots per exercise id, from `captureStageSnapshots` - absent entirely when none were captured. */
  images?: Record<string, SessionExerciseImages>;
}) {
  const logs = session.exercises.flatMap((e) =>
    e.takes.map((t) => ({ exercise: e.name, log: t.ref.log })).filter((x): x is { exercise: string; log: RehabLogEntry } => !!x.log)
  );

  return (
    <Document title={`${session.patient} - session ${session.sessionId}`}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{session.patient}</Text>
        <Text style={styles.muted}>
          {sessionNumber ? `Session ${sessionNumber} · ` : ''}
          {fmtDay(session.start)}, {fmtTime(session.start)}
          {session.end ? ` – ${fmtTime(session.end)}` : ''} · {session.program}
        </Text>
        <Text style={{ ...styles.muted, marginTop: 2 }}>
          {session.physio !== 'Unassigned' ? `Physiotherapist: ${session.physio} · ` : ''}
          {session.clinic ? `${session.clinic} · ` : ''}
          Condition: {session.condition || 'Not recorded'}
        </Text>

        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>COMPLETION</Text>
            <Text style={styles.statValue}>{session.completionPct}%</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>REPS (DONE / PLANNED)</Text>
            <Text style={styles.statValue}>
              {session.executedLoad} / {session.plannedLoad}
            </Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>EXERCISES</Text>
            <Text style={styles.statValue}>
              {session.completedEx} / {session.totalEx}
            </Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>LOAD DEVIATION</Text>
            <Text style={styles.statValue}>
              {session.loadDev > 0 ? '+' : ''}
              {session.loadDev}%
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.h2}>Reps done vs planned, by exercise</Text>
          <RepsChart exercises={session.exercises} />
        </View>

        <View style={styles.section}>
          <Text style={styles.h2}>Exercises ({session.exercises.length})</Text>
          <View style={styles.table}>
            <View style={styles.trHead}>
              <Text style={styles.tdHead}>Exercise</Text>
              <Text style={styles.tdHead}>Focus</Text>
              <Text style={styles.tdHead}>Reps</Text>
              <Text style={styles.tdHead}>Sets</Text>
              <Text style={styles.tdHead}>Completion</Text>
            </View>
            {session.exercises.length === 0 ? (
              <View style={styles.tr}>
                <Text style={{ ...styles.td, flex: 5, color: MUTED }}>No exercises recorded.</Text>
              </View>
            ) : (
              session.exercises.map((e) => (
                <View style={styles.tr} key={e.id}>
                  <Text style={styles.td}>{e.name}</Text>
                  <Text style={styles.td}>{e.focus || '-'}</Text>
                  <Text style={styles.td}>
                    {e.doneReps} / {e.plannedReps}
                  </Text>
                  <Text style={styles.td}>
                    {e.setsDone} / {e.setsPlanned}
                  </Text>
                  <Text style={{ ...styles.td, color: e.pct >= 100 ? GREEN : e.pct >= 60 ? AMBER : RED }}>{e.pct}%</Text>
                </View>
              ))
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.h2}>Patient&apos;s own log ({logs.length})</Text>
          {logs.length === 0 ? (
            <Text style={{ fontSize: 9, color: MUTED }}>Nothing was logged for this session.</Text>
          ) : (
            logs.map((l, i) => <PainLogCard key={i} exerciseName={l.exercise} log={l.log} />)
          )}
        </View>

        <Text style={{ position: 'absolute', bottom: 24, left: 32, right: 32, fontSize: 8, color: MUTED }}>
          Generated by Smartan Rehab from this session&apos;s recorded reps and the patient&apos;s own log. Nothing here is
          estimated beyond what the patient&apos;s app recorded.
        </Text>
      </Page>

      <MovementAnalysisPages session={session} images={images} />
    </Document>
  );
}
