/**
 * Patient report PDF
 *
 * Renders `PatientReportData` (see patientReport.ts) as a document: the same
 * figures the Overview tab shows, over the chosen window, with a sessions bar
 * chart and a pain trend chart drawn as PDF vector shapes - not a screenshot.
 */

import React from 'react';
import { Document, Page, View, Text, Svg, Rect, Circle, Polyline, Line, StyleSheet } from '@react-pdf/renderer';
import type { PatientReportData } from './patientReport';
import { painRisk } from '@/shared/painRisk';
import type { SessionExerciseImages } from './analysisSections';
import { MovementAnalysisPages } from './MovementAnalysisPages';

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
});

function painTone(score: number | null) {
  if (score == null) return MUTED;
  const risk = painRisk({ score, reported: true });
  return risk === 'At risk' ? RED : risk === 'Moderate' ? AMBER : GREEN;
}

/** A plain bar chart of sessions per day, drawn as PDF rects - never more than ~30 bars (the largest window offered). */
function SessionsChart({ days }: { days: PatientReportData['days'] }) {
  const width = 500;
  const height = 110;
  const padX = 4;
  const max = Math.max(1, ...days.map((d) => d.sessions));
  const barW = (width - padX * 2) / days.length;

  return (
    <Svg width={width} height={height + 14}>
      {days.map((d, i) => {
        const h = Math.max(2, (d.sessions / max) * height);
        return (
          <Rect
            key={d.date}
            x={padX + i * barW + barW * 0.15}
            y={height - h}
            width={barW * 0.7}
            height={h}
            fill={d.sessions > 0 ? GREEN : LINE}
          />
        );
      })}
      <Line x1={padX} y1={height} x2={width - padX} y2={height} stroke={LINE} strokeWidth={1} />
    </Svg>
  );
}

/** A pain-score line across the window - days with nothing logged are simply absent from the line, never shown as zero. */
function PainChart({ days }: { days: PatientReportData['days'] }) {
  const width = 500;
  const height = 90;
  const padX = 4;
  const logged = days.map((d, i) => ({ i, score: d.pain })).filter((p): p is { i: number; score: number } => p.score != null);
  const stepX = (width - padX * 2) / Math.max(1, days.length - 1);
  const y = (score: number) => height - 10 - (score / 10) * (height - 20);

  if (!logged.length) {
    return (
      <Text style={{ fontSize: 9, color: MUTED, marginTop: 4 }}>No pain was logged in this window.</Text>
    );
  }

  return (
    <Svg width={width} height={height}>
      <Line x1={padX} y1={height - 10} x2={width - padX} y2={height - 10} stroke={LINE} strokeWidth={1} />
      <Polyline
        points={logged.map((p) => `${padX + p.i * stepX},${y(p.score)}`).join(' ')}
        fill="none"
        stroke={GREEN}
        strokeWidth={1.5}
      />
      {logged.map((p) => (
        <Circle key={p.i} cx={padX + p.i * stepX} cy={y(p.score)} r={2.5} fill={painTone(p.score)} />
      ))}
    </Svg>
  );
}

export function PatientReportDocument({
  report,
  images = {},
}: {
  report: PatientReportData;
  /** Real 3D snapshots, keyed by session id then exercise id - from `captureSessionImages` per session in the window. */
  images?: Record<string, Record<string, SessionExerciseImages>>;
}) {
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
  const repsPct = pct(report.doneReps, report.plannedReps);
  const exPct = pct(report.exercisesDone, report.exercises);

  return (
    <Document title={`${report.patientName} - ${report.windowDays} day report`}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{report.patientName}</Text>
        <Text style={styles.muted}>{report.condition || 'No condition on record'}</Text>
        <Text style={{ ...styles.muted, marginTop: 6 }}>
          Last {report.windowDays} days · {report.from} to {report.to} · generated{' '}
          {report.generatedAt.toLocaleString()}
        </Text>

        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>SESSIONS</Text>
            <Text style={styles.statValue}>
              {report.sessionsDone} / {report.daysAssigned || report.sessionsDone}
            </Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>ADHERENCE</Text>
            <Text style={styles.statValue}>{report.adherencePct != null ? `${report.adherencePct}%` : '-'}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>EXERCISES COMPLETED</Text>
            <Text style={styles.statValue}>
              {report.exercisesDone} / {report.exercises || report.exercisesDone}
              {exPct != null ? ` (${exPct}%)` : ''}
            </Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>PAIN REPORTED</Text>
            <Text style={styles.statValue}>
              {report.painCount} ex.{report.worstPain.score != null ? ` · ${report.worstPain.score}/10` : ''}
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.h2}>Sessions per day</Text>
          <SessionsChart days={report.days} />
        </View>

        <View style={styles.section}>
          <Text style={styles.h2}>Pain trend (worst score logged per day)</Text>
          <PainChart days={report.days} />
        </View>

        <View style={styles.section}>
          <Text style={styles.h2}>Sessions in this window ({report.sessions.length})</Text>
          <View style={styles.table}>
            <View style={styles.trHead}>
              <Text style={styles.tdHead}>Session</Text>
              <Text style={styles.tdHead}>When</Text>
              <Text style={styles.tdHead}>Program</Text>
              <Text style={styles.tdHead}>Reps</Text>
              <Text style={styles.tdHead}>Exercises</Text>
              <Text style={styles.tdHead}>Pain</Text>
            </View>
            {report.sessions.length === 0 ? (
              <View style={styles.tr}>
                <Text style={{ ...styles.td, flex: 6, color: MUTED }}>No sessions recorded in this window.</Text>
              </View>
            ) : (
              report.sessions.map((s, i) => (
                <View style={styles.tr} key={i}>
                  <Text style={styles.td}>{s.label}</Text>
                  <Text style={styles.td}>{s.date}</Text>
                  <Text style={styles.td}>{s.program}</Text>
                  <Text style={styles.td}>
                    {s.doneReps} / {s.plannedReps}
                  </Text>
                  <Text style={styles.td}>
                    {s.exercisesDone} / {s.exercises}
                  </Text>
                  <Text style={{ ...styles.td, color: painTone(s.pain.score) }}>
                    {s.pain.score != null ? `${s.pain.score}/10` : s.pain.reported ? 'Reported' : 'None'}
                  </Text>
                </View>
              ))
            )}
          </View>
        </View>

        <Text style={{ position: 'absolute', bottom: 24, left: 32, right: 32, fontSize: 8, color: MUTED }}>
          Generated by Smartan Rehab from the patient&apos;s own recorded sessions. {repsPct != null ? `${repsPct}% of started reps were completed across this window. ` : ''}
          Figures reflect only sessions and pain logs the patient submitted.
        </Text>
      </Page>

      {report.fullSessions.map(({ label, session }) => (
        <MovementAnalysisPages key={session.id} session={session} sessionLabel={label} images={images[session.id]} />
      ))}
    </Document>
  );
}
