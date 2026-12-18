/**
 * Patient Metrics Aggregation
 *
 * Server-side logic for aggregating session data into weekly metrics,
 * detecting progress anomalies, and generating alerts.
 *
 * This module is called by:
 * - Cloud Functions (daily scheduled aggregation)
 * - Server actions (on-demand metric refresh)
 */

import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { USERS } from '@/shared/collections';
import type {
  WeekMetrics,
  PatientMetrics,
  ProgressAlert,
  JointAngleData,
  WeeklyAggregationResult,
  AlertCondition,
  ProgramPhase,
} from '@/types/patient-metrics';

// Collection names
const PATIENT_METRICS = 'patient_metrics';
const GYM_SESSIONS = 'gym_sessions';
const REHAB_PROGRAMS = 'rehab_programs';

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Get Monday of the week for a given date
 */
function getWeekStart(date: Date): string {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Adjust when day is Sunday
  d.setDate(diff);
  return d.toISOString().split('T')[0]; // YYYY-MM-DD
}

/**
 * Get Sunday of the week for a given date
 */
function getWeekEnd(date: Date): string {
  const weekStart = new Date(getWeekStart(date));
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);
  return weekEnd.toISOString().split('T')[0];
}

/**
 * Get date range for the last N weeks
 */
function getLastNWeeks(n: number, endDate: Date = new Date()): Array<{ start: string; end: string }> {
  const weeks: Array<{ start: string; end: string }> = [];
  let currentDate = new Date(endDate);

  for (let i = 0; i < n; i++) {
    const start = getWeekStart(currentDate);
    const end = getWeekEnd(currentDate);
    weeks.push({ start, end });

    // Move to previous week
    currentDate = new Date(currentDate);
    currentDate.setDate(currentDate.getDate() - 7);
  }

  return weeks.reverse(); // Return chronological order (oldest first)
}

// ============================================================================
// Session Data Extraction
// ============================================================================

/**
 * Extract joint angle data from a session document
 * This would parse the animation clips to get joint angles
 */
async function extractJointAnglesFromSession(
  patientId: string,
  sessionId: string
): Promise<JointAngleData[]> {
  const sessionDoc = await adminDb
    .collection(USERS)
    .doc(patientId)
    .collection('sessions')
    .doc(sessionId)
    .get();

  if (!sessionDoc.exists) {
    return [];
  }

  const sessionData = sessionDoc.data();
  const jointAngles: JointAngleData[] = [];

  // TODO: This would need to be implemented with actual animation clip parsing
  // For now, returning empty array - will be filled in when integrating with
  // existing session analysis code (src/lib/sessions/analysis.ts)

  // The implementation would:
  // 1. Read model_animations from sessionData
  // 2. For each animation file, fetch and parse the .anim.bin.br file
  // 3. Extract joint angles from the parsed animation data
  // 4. Calculate peak flexion/extension per rep
  // 5. Get form scores from existing analysis

  return jointAngles;
}

/**
 * Get all sessions for a patient within a date range
 */
async function getSessionsInRange(
  patientId: string,
  startDate: string,
  endDate: string
): Promise<string[]> {
  const sessionsSnapshot = await adminDb
    .collection(USERS)
    .doc(patientId)
    .collection('sessions')
    .where('start', '>=', new Date(startDate))
    .where('start', '<=', new Date(endDate + 'T23:59:59'))
    .get();

  return sessionsSnapshot.docs.map((doc) => doc.id);
}

/**
 * Calculate adherence percentage for a week
 */
async function calculateWeeklyAdherence(
  patientId: string,
  weekStart: string,
  weekEnd: string
): Promise<number> {
  // Get assigned programs for the week
  const programDocs = [];
  const startDate = new Date(weekStart);
  const endDate = new Date(weekEnd);

  for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
    const dateStr = d.toISOString().split('T')[0];
    const programId = `${patientId}_${dateStr}`;

    try {
      const programDoc = await adminDb.collection(REHAB_PROGRAMS).doc(programId).get();
      if (programDoc.exists) {
        programDocs.push(programDoc.data());
      }
    } catch (error) {
      console.error(`Error fetching program ${programId}:`, error);
    }
  }

  if (programDocs.length === 0) {
    return 100; // No programs assigned = 100% adherence by default
  }

  // Get completed sessions
  const sessionIds = await getSessionsInRange(patientId, weekStart, weekEnd);

  // Calculate adherence as percentage of days with sessions vs days with programs
  const adherencePct = (sessionIds.length / programDocs.length) * 100;
  return Math.min(100, Math.round(adherencePct));
}

// ============================================================================
// Weekly Metrics Aggregation
// ============================================================================

/**
 * Aggregate metrics for a single week
 */
export async function aggregateWeekMetrics(
  patientId: string,
  weekStart: string
): Promise<WeekMetrics> {
  const weekEnd = getWeekEnd(new Date(weekStart));

  // Get all sessions for this week
  const sessionIds = await getSessionsInRange(patientId, weekStart, weekEnd);

  if (sessionIds.length === 0) {
    // No sessions this week - return zeros
    return {
      week_start: weekStart,
      knee_flexion_avg: 0,
      knee_extension_avg: 0,
      form_score_avg: 0,
      reps_completed: 0,
      sessions_completed: 0,
      adherence_pct: 0,
    };
  }

  // Extract joint angles from all sessions
  const allJointAngles: JointAngleData[] = [];
  for (const sessionId of sessionIds) {
    const angles = await extractJointAnglesFromSession(patientId, sessionId);
    allJointAngles.push(...angles);
  }

  // Calculate averages
  const totalReps = allJointAngles.length;
  const avgKneeFlexion =
    totalReps > 0
      ? allJointAngles.reduce((sum, d) => sum + d.peak_flexion, 0) / totalReps
      : 0;
  const avgKneeExtension =
    totalReps > 0
      ? allJointAngles.reduce((sum, d) => sum + d.peak_extension, 0) / totalReps
      : 0;
  const avgFormScore =
    totalReps > 0
      ? allJointAngles.reduce((sum, d) => sum + d.form_score, 0) / totalReps
      : 0;

  // Calculate adherence
  const adherencePct = await calculateWeeklyAdherence(patientId, weekStart, weekEnd);

  return {
    week_start: weekStart,
    knee_flexion_avg: Math.round(avgKneeFlexion * 10) / 10, // 1 decimal place
    knee_extension_avg: Math.round(avgKneeExtension * 10) / 10,
    form_score_avg: Math.round(avgFormScore),
    reps_completed: totalReps,
    sessions_completed: sessionIds.length,
    adherence_pct: adherencePct,
  };
}

/**
 * Aggregate metrics for the last N weeks
 */
export async function aggregateLastNWeeks(
  patientId: string,
  numberOfWeeks: number = 8
): Promise<WeekMetrics[]> {
  const weeks = getLastNWeeks(numberOfWeeks);
  const weeklyMetrics: WeekMetrics[] = [];

  for (const week of weeks) {
    const metrics = await aggregateWeekMetrics(patientId, week.start);
    weeklyMetrics.push(metrics);
  }

  return weeklyMetrics;
}

// ============================================================================
// Progress Alert Detection
// ============================================================================

/**
 * Detect high adherence with low improvement
 * "Doing the work, not getting the result"
 */
function detectHighAdherenceLowImprovement(
  weeklyMetrics: WeekMetrics[]
): ProgressAlert | null {
  if (weeklyMetrics.length < 4) {
    return null; // Need at least 4 weeks of data
  }

  // Get last 4 weeks
  const recentWeeks = weeklyMetrics.slice(-4);

  // Check if adherence is consistently high (>85%)
  const avgAdherence =
    recentWeeks.reduce((sum, w) => sum + w.adherence_pct, 0) / recentWeeks.length;
  if (avgAdherence < 85) {
    return null;
  }

  // Check if improvement is low (<5% over 4 weeks)
  const firstWeekFlexion = recentWeeks[0].knee_flexion_avg;
  const lastWeekFlexion = recentWeeks[recentWeeks.length - 1].knee_flexion_avg;
  const improvementPct =
    firstWeekFlexion > 0 ? ((lastWeekFlexion - firstWeekFlexion) / firstWeekFlexion) * 100 : 0;

  if (improvementPct < 5) {
    const totalSessions = recentWeeks.reduce((sum, w) => sum + w.sessions_completed, 0);
    const assignedSessions = recentWeeks.reduce(
      (sum, w) => sum + Math.ceil((w.sessions_completed * 100) / Math.max(w.adherence_pct, 1)),
      0
    );

    return {
      type: 'warning',
      message: 'Doing the work, not getting the result',
      detected_at: Timestamp.now() as any,
      metrics_reference: {
        sessions_completed: totalSessions,
        sessions_assigned: assignedSessions,
        improvement_pct: Math.round(improvementPct * 10) / 10,
        expected_improvement_pct: 10, // Expected at least 10% over 4 weeks
      },
      dismissed: false,
    };
  }

  return null;
}

/**
 * Detect performance plateau
 */
function detectPlateau(weeklyMetrics: WeekMetrics[]): ProgressAlert | null {
  if (weeklyMetrics.length < 3) {
    return null;
  }

  const recentWeeks = weeklyMetrics.slice(-3);

  // Check if knee flexion has changed less than 2 degrees over 3 weeks
  const maxFlexion = Math.max(...recentWeeks.map((w) => w.knee_flexion_avg));
  const minFlexion = Math.min(...recentWeeks.map((w) => w.knee_flexion_avg));
  const range = maxFlexion - minFlexion;

  if (range < 2) {
    return {
      type: 'info',
      message: 'Progress has plateaued. Consider adjusting the program intensity.',
      detected_at: Timestamp.now() as any,
      metrics_reference: {
        sessions_completed: recentWeeks.reduce((sum, w) => sum + w.sessions_completed, 0),
        sessions_assigned: 0, // Not relevant for this alert
        improvement_pct: 0,
        expected_improvement_pct: 5,
      },
      dismissed: false,
    };
  }

  return null;
}

/**
 * Detect all alert conditions for a patient
 */
export async function detectProgressAlerts(weeklyMetrics: WeekMetrics[]): Promise<ProgressAlert[]> {
  const alerts: ProgressAlert[] = [];

  // Check various conditions
  const highAdherenceLowImprovement = detectHighAdherenceLowImprovement(weeklyMetrics);
  if (highAdherenceLowImprovement) {
    alerts.push(highAdherenceLowImprovement);
  }

  const plateau = detectPlateau(weeklyMetrics);
  if (plateau) {
    alerts.push(plateau);
  }

  // TODO: Add more alert detection logic:
  // - Form degradation (form scores declining)
  // - Excellent progress (ahead of targets)
  // - Regression (performance declining)

  return alerts;
}

// ============================================================================
// Program Phase Information
// ============================================================================

/**
 * Get current program phase for a patient
 */
export async function getCurrentProgramPhase(patientId: string): Promise<ProgramPhase> {
  // TODO: This would need to be integrated with existing program/template logic
  // For now, returning a placeholder

  return {
    phase_name: 'ACL rehabilitation — phase 2',
    phase_number: 2,
    start_date: '2024-09-01',
    target_end_date: '2024-10-27',
    total_weeks: 8,
    current_week: 5,
    adherence_pct: 92,
    reps_completion_pct: 88,
  };
}

// ============================================================================
// Main Aggregation Function
// ============================================================================

/**
 * Update all metrics for a patient
 * This is the main entry point called by Cloud Functions or server actions
 */
export async function updatePatientMetrics(
  patientId: string,
  workspaceId: string
): Promise<PatientMetrics> {
  // Aggregate last 12 weeks of metrics
  const weeklyMetrics = await aggregateLastNWeeks(patientId, 12);

  // Detect progress alerts
  const alerts = await detectProgressAlerts(weeklyMetrics);

  // Get current program phase
  const currentPhase = await getCurrentProgramPhase(patientId);

  // Create metrics document
  const metrics: PatientMetrics = {
    patient_id: patientId,
    workspace_id: workspaceId,
    weekly_metrics: weeklyMetrics,
    current_phase: currentPhase,
    alerts: alerts,
    target_metrics: {
      knee_flexion_target: 125,
      knee_extension_target: -2,
      target_date: currentPhase.target_end_date,
    },
    updated_at: Timestamp.now() as any,
    last_aggregation_run: Timestamp.now() as any,
  };

  // Save to Firestore
  await adminDb.collection(PATIENT_METRICS).doc(patientId).set(metrics);

  return metrics;
}

/**
 * Get patient metrics (read from cache)
 */
export async function getPatientMetrics(patientId: string): Promise<PatientMetrics | null> {
  const metricsDoc = await adminDb.collection(PATIENT_METRICS).doc(patientId).get();

  if (!metricsDoc.exists) {
    return null;
  }

  return metricsDoc.data() as PatientMetrics;
}

/**
 * Dismiss an alert
 */
export async function dismissAlert(patientId: string, alertIndex: number): Promise<void> {
  const metricsDoc = await adminDb.collection(PATIENT_METRICS).doc(patientId).get();

  if (!metricsDoc.exists) {
    throw new Error('Patient metrics not found');
  }

  const metrics = metricsDoc.data() as PatientMetrics;

  if (alertIndex < 0 || alertIndex >= metrics.alerts.length) {
    throw new Error('Invalid alert index');
  }

  metrics.alerts[alertIndex].dismissed = true;
  metrics.alerts[alertIndex].dismissed_at = Timestamp.now() as any;

  await adminDb.collection(PATIENT_METRICS).doc(patientId).update({
    alerts: metrics.alerts,
    updated_at: Timestamp.now() as any,
  });
}
