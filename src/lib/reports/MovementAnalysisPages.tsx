/**
 * One PDF page per exercise with a recorded, analysed clip - "At a glance",
 * the captured peak/lowest/riskiest frames, "Major check points",
 * "Repetitions" and "Line of action", exactly as `AnalysisPanel.tsx` shows
 * them live. Shared by the single-session PDF and the multi-day patient
 * report, so a session's movement analysis reads identically either way.
 */

import React from 'react';
import { Page, Text, StyleSheet } from '@react-pdf/renderer';
import { fmtDay, type Session } from '@/lib/sessions/model';
import { analysisReps, kneeReadsAsBend, withKneeAsShown } from '@/lib/sessions/analysis';
import {
  AtAGlanceSection,
  CapturedMoments,
  DisplayCardsSection,
  LineOfActionSection,
  MajorCheckPointsSection,
  RepetitionsSection,
  type HeelSide,
  type SessionExerciseImages,
} from './analysisSections';

const INK = '#1A1F1E';
const MUTED = '#6B7572';

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 10, color: INK, fontFamily: 'Helvetica' },
  h1: { fontSize: 18, fontWeight: 700, marginBottom: 2 },
  muted: { color: MUTED, fontSize: 9 },
});

export function MovementAnalysisPages({
  session,
  sessionLabel,
  images = {},
}: {
  session: Session;
  /** e.g. "Session 12", shown beside the patient's name; omitted when the session already has its own cover page. */
  sessionLabel?: string;
  /** Real 3D snapshots per exercise id, from `captureSessionImages` - absent entirely when none were captured. */
  images?: Record<string, SessionExerciseImages>;
}) {
  return (
    <>
      {session.exercises
        .filter((e) => e.facts?.analysis)
        .map((e) => {
          const bend = kneeReadsAsBend(e.position, e.facts?.analysis?.report.exercise || e.name);
          const analysis = withKneeAsShown(e.facts!.analysis, bend)!;
          const reps = analysisReps(analysis);
          const heelSide = analysis.report.heelSide as HeelSide | undefined;
          const display = e.facts?.display;
          const exImages = images[e.id];
          return (
            <Page key={`${session.id}-${e.id}`} size="A4" style={styles.page}>
              <Text style={styles.h1}>{e.name}</Text>
              <Text style={styles.muted}>
                {session.patient}
                {sessionLabel ? ` · ${sessionLabel}` : ''} · {fmtDay(session.start)} · movement analysis, from the recorded clip
              </Text>
              {/* The replay prefers the app's own reading cards (display.npz) when it has them, falling
                  back to analysis.json's readings otherwise - same precedence here. */}
              {display && display.cards.length > 0 ? (
                <DisplayCardsSection display={display} frameCount={e.facts!.clip.frameCount} fps={analysis.fps} images={exImages?.cards} />
              ) : (
                <AtAGlanceSection analysis={analysis} reps={reps} images={exImages?.readings} />
              )}
              <CapturedMoments images={exImages} />
              <MajorCheckPointsSection analysis={analysis} />
              <RepetitionsSection analysis={analysis} reps={reps} fps={analysis.fps} />
              <LineOfActionSection heelSide={heelSide} />
              <Text style={{ position: 'absolute', bottom: 24, left: 32, right: 32, fontSize: 8, color: MUTED }}>
                From the capture pipeline&apos;s own analysis of this clip - the same numbers the live replay&apos;s
                analysis panel shows for {e.name}.
              </Text>
            </Page>
          );
        })}
    </>
  );
}
