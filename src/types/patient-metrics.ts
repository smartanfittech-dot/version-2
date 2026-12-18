import { Timestamp } from 'firebase/firestore';

/**
 * Patient Metrics Types
 *
 * Type definitions for enhanced patient overview and progress tracking.
 * Used for week-over-week comparisons, progress charts, and alerts.
 */

// ============================================================================
// Core Metrics Models
// ============================================================================

export interface WeekMetrics {
  week_start: string; // YYYY-MM-DD (Monday)
  knee_flexion_avg: number; // Average knee flexion in degrees
  knee_extension_avg: number; // Average knee extension in degrees
  form_score_avg: number; // Average form score (0-100)
  reps_completed: number; // Total reps completed this week
  sessions_completed: number; // Number of sessions completed
  adherence_pct: number; // Adherence percentage (0-100)
}

export interface ProgramPhase {
  phase_name: string; // e.g., "ACL rehabilitation — phase 2"
  phase_number: number; // e.g., 2
  start_date: string; // YYYY-MM-DD
  target_end_date: string; // YYYY-MM-DD
  total_weeks: number; // Total weeks in program
  current_week: number; // Current week number (e.g., 5 of 8)
  adherence_pct: number; // Adherence percentage (0-100)
  reps_completion_pct: number; // Reps completion percentage (0-100)
}

export interface ProgressAlert {
  type: 'warning' | 'info' | 'success';
  message: string; // e.g., "Doing the work, not getting the result"
  detected_at: Timestamp;
  metrics_reference: {
    sessions_completed: number;
    sessions_assigned: number;
    improvement_pct: number; // Percentage improvement in key metric
    expected_improvement_pct: number; // Expected improvement
  };
  dismissed: boolean;
  dismissed_at?: Timestamp;
}

export interface PatientMetrics {
  patient_id: string;
  workspace_id: string;

  // Weekly aggregated metrics (last 8-12 weeks)
  weekly_metrics: WeekMetrics[];

  // Current program phase information
  current_phase: ProgramPhase;

  // Progress alerts
  alerts: ProgressAlert[];

  // Target metrics for this patient's condition
  target_metrics: {
    knee_flexion_target: number; // Target knee flexion in degrees
    knee_extension_target: number; // Target knee extension in degrees
    target_date: string; // YYYY-MM-DD
  };

  // Metadata
  updated_at: Timestamp;
  last_aggregation_run: Timestamp;
}

// ============================================================================
// UI/Presentation Models
// ============================================================================

export interface ProgressComparisonRow {
  metric: string; // Display name, e.g., "Knee flexion (peak)"
  currentWeek: number | string; // Current week value
  previousWeek: number | string; // Previous week value
  change: number; // Percentage or absolute change
  changeDirection: 'up' | 'down' | 'flat';
  unit: string; // e.g., "°", "reps", ""
  isPositive: boolean; // Is upward change good for this metric?
}

export interface ProgressChartData {
  weekLabel: string; // e.g., "Wk 1", "Wk 2"
  weekStart: string; // YYYY-MM-DD
  value: number; // Metric value
  target?: number; // Target value for this week (optional)
  barColor: string; // Color for the bar (based on progress)
}

export interface ProgressAlertUI {
  type: 'warning' | 'info' | 'success';
  title: string; // Short title
  message: string; // Full message
  icon: string; // Icon name/identifier
  backgroundColor: string; // CSS color
  textColor: string; // CSS color
  borderColor: string; // CSS color
}

// ============================================================================
// Calculation Helper Types
// ============================================================================

export interface MetricsAggregationInput {
  patient_id: string;
  workspace_id: string;
  week_start: string; // YYYY-MM-DD (Monday)
  week_end: string; // YYYY-MM-DD (Sunday)
  session_ids: string[]; // Sessions to aggregate
}

export interface JointAngleData {
  exercise_id: string;
  exercise_name: string;
  rep_number: number;
  peak_flexion: number; // Peak knee flexion in this rep
  peak_extension: number; // Peak knee extension in this rep
  form_score: number; // Form score for this rep (0-100)
}

export interface WeeklyAggregationResult {
  week_start: string;
  total_sessions: number;
  total_reps: number;
  avg_knee_flexion: number;
  avg_knee_extension: number;
  avg_form_score: number;
  adherence_pct: number;
}

// ============================================================================
// Alert Detection Types
// ============================================================================

export type AlertCondition =
  | 'high_adherence_low_improvement' // Doing the work, not getting result
  | 'low_adherence_good_improvement' // Good progress despite low adherence
  | 'plateau' // No improvement for 2+ weeks
  | 'regression' // Performance declining
  | 'excellent_progress' // Ahead of schedule
  | 'form_degradation'; // Form score declining

export interface AlertDetectionRule {
  condition: AlertCondition;
  threshold: {
    adherence_min?: number;
    adherence_max?: number;
    improvement_min?: number;
    improvement_max?: number;
    weeks_window: number; // Number of weeks to analyze
  };
  alert_config: {
    type: ProgressAlert['type'];
    message_template: string; // Template with placeholders
  };
}

// ============================================================================
// Firestore Document Types
// ============================================================================

export interface PatientMetricsDocument {
  // Firestore document path: patient_metrics/{patientId}
  patient_id: string;
  workspace_id: string;
  weekly_metrics: WeekMetrics[];
  current_phase: ProgramPhase;
  alerts: ProgressAlert[];
  target_metrics: {
    knee_flexion_target: number;
    knee_extension_target: number;
    target_date: string;
  };
  updated_at: Timestamp;
  last_aggregation_run: Timestamp;
}

export interface WeeklyMetricsCache {
  // Firestore document path: patient_metrics/{patientId}/weekly/{week_start}
  patient_id: string;
  week_start: string; // YYYY-MM-DD
  metrics: WeekMetrics;
  raw_data: {
    session_count: number;
    total_reps: number;
    joint_angles: JointAngleData[];
  };
  created_at: Timestamp;
}
