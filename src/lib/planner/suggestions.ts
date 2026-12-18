/**
 * Program Planner Suggestions
 *
 * AI-driven algorithm for suggesting program modifications based on
 * patient progress metrics, adherence, and form analysis.
 *
 * Suggestions include:
 * - Volume adjustments (increase/decrease reps or sets)
 * - Exercise swaps (easier/harder variations)
 * - Progression recommendations (advance to next phase)
 */

import 'server-only';

import type { WeekMetrics, PatientMetrics } from '@/types/patient-metrics';
import { getPatientMetrics } from '@/lib/patients/metrics';

// ============================================================================
// Types
// ============================================================================

export type SuggestionType =
  | 'reduce_volume'
  | 'increase_volume'
  | 'swap_exercise'
  | 'progress_phase'
  | 'maintain_current'
  | 'add_rest_day'
  | 'improve_form_focus';

export type SuggestionPriority = 'high' | 'medium' | 'low';

export interface ProgramSuggestion {
  type: SuggestionType;
  priority: SuggestionPriority;
  title: string;
  description: string;
  reasoning: string;
  action: SuggestionAction;
  metrics_reference: {
    current_adherence: number;
    recent_improvement: number;
    avg_form_score: number;
  };
}

export type SuggestionAction =
  | { type: 'adjust_volume'; exercise_ids: string[]; adjustment: number } // +/- percentage
  | { type: 'replace_exercise'; old_exercise_id: string; new_exercise_id: string }
  | { type: 'add_exercise'; exercise_id: string; position: number }
  | { type: 'remove_exercise'; exercise_id: string }
  | { type: 'adjust_schedule'; change_description: string };

// ============================================================================
// Suggestion Rules & Thresholds
// ============================================================================

const THRESHOLDS = {
  // Adherence thresholds
  LOW_ADHERENCE: 60,
  GOOD_ADHERENCE: 80,
  EXCELLENT_ADHERENCE: 95,

  // Improvement thresholds (percentage change over 2 weeks)
  MINIMAL_IMPROVEMENT: 3,
  GOOD_IMPROVEMENT: 10,
  EXCELLENT_IMPROVEMENT: 20,

  // Form score thresholds
  POOR_FORM: 60,
  ACCEPTABLE_FORM: 75,
  GOOD_FORM: 85,

  // Rep completion thresholds
  LOW_COMPLETION: 70,
  GOOD_COMPLETION: 90,
  EXCELLENT_COMPLETION: 100,
};

// ============================================================================
// Metrics Analysis
// ============================================================================

/**
 * Calculate improvement percentage over the last N weeks
 */
function calculateImprovement(weeklyMetrics: WeekMetrics[], weeksToCompare: number = 2): number {
  if (weeklyMetrics.length < weeksToCompare + 1) {
    return 0;
  }

  const recentWeeks = weeklyMetrics.slice(-weeksToCompare);
  const baselineWeek = weeklyMetrics[weeklyMetrics.length - weeksToCompare - 1];

  const currentAvg =
    recentWeeks.reduce((sum, w) => sum + w.knee_flexion_avg, 0) / recentWeeks.length;
  const baselineAvg = baselineWeek.knee_flexion_avg;

  if (baselineAvg === 0) {
    return 0;
  }

  return ((currentAvg - baselineAvg) / baselineAvg) * 100;
}

/**
 * Get average adherence over recent weeks
 */
function getRecentAdherence(weeklyMetrics: WeekMetrics[], weeks: number = 2): number {
  if (weeklyMetrics.length === 0) {
    return 0;
  }

  const recentWeeks = weeklyMetrics.slice(-weeks);
  return recentWeeks.reduce((sum, w) => sum + w.adherence_pct, 0) / recentWeeks.length;
}

/**
 * Get average form score over recent weeks
 */
function getRecentFormScore(weeklyMetrics: WeekMetrics[], weeks: number = 2): number {
  if (weeklyMetrics.length === 0) {
    return 0;
  }

  const recentWeeks = weeklyMetrics.slice(-weeks);
  return recentWeeks.reduce((sum, w) => sum + w.form_score_avg, 0) / recentWeeks.length;
}

/**
 * Check if form score is declining
 */
function isFormDeclining(weeklyMetrics: WeekMetrics[]): boolean {
  if (weeklyMetrics.length < 3) {
    return false;
  }

  const recent3Weeks = weeklyMetrics.slice(-3);

  // Check if each week is lower than the previous
  for (let i = 1; i < recent3Weeks.length; i++) {
    if (recent3Weeks[i].form_score_avg >= recent3Weeks[i - 1].form_score_avg) {
      return false;
    }
  }

  return true;
}

// ============================================================================
// Suggestion Generation Rules
// ============================================================================

/**
 * Suggest reducing volume when:
 * - High adherence (>85%) but low improvement (<5%)
 * - Form scores declining
 * - Low rep completion (<70%)
 */
function checkReduceVolume(metrics: PatientMetrics): ProgramSuggestion | null {
  const { weekly_metrics, current_phase } = metrics;
  const adherence = getRecentAdherence(weekly_metrics);
  const improvement = calculateImprovement(weekly_metrics);
  const formScore = getRecentFormScore(weekly_metrics);
  const formDeclining = isFormDeclining(weekly_metrics);

  const shouldReduce =
    (adherence > THRESHOLDS.GOOD_ADHERENCE &&
      improvement < THRESHOLDS.MINIMAL_IMPROVEMENT &&
      formScore < THRESHOLDS.ACCEPTABLE_FORM) ||
    formDeclining ||
    current_phase.reps_completion_pct < THRESHOLDS.LOW_COMPLETION;

  if (shouldReduce) {
    return {
      type: 'reduce_volume',
      priority: 'high',
      title: 'Reduce exercise volume',
      description:
        'Consider reducing reps by 20-30% to allow better form and recovery. Focus on quality over quantity.',
      reasoning: formDeclining
        ? 'Form scores have been declining over the past 3 weeks, indicating fatigue or overwork.'
        : 'High adherence but minimal improvement suggests the current load may be too challenging.',
      action: {
        type: 'adjust_volume',
        exercise_ids: [], // Will be filled by the planner UI
        adjustment: -25, // -25%
      },
      metrics_reference: {
        current_adherence: Math.round(adherence),
        recent_improvement: Math.round(improvement * 10) / 10,
        avg_form_score: Math.round(formScore),
      },
    };
  }

  return null;
}

/**
 * Suggest increasing volume when:
 * - Excellent adherence (>95%) and good improvement (>10%)
 * - Consistently high rep completion (>95%)
 * - Good form scores (>85%)
 */
function checkIncreaseVolume(metrics: PatientMetrics): ProgramSuggestion | null {
  const { weekly_metrics, current_phase } = metrics;
  const adherence = getRecentAdherence(weekly_metrics);
  const improvement = calculateImprovement(weekly_metrics);
  const formScore = getRecentFormScore(weekly_metrics);

  const shouldIncrease =
    adherence > THRESHOLDS.EXCELLENT_ADHERENCE &&
    improvement > THRESHOLDS.GOOD_IMPROVEMENT &&
    formScore > THRESHOLDS.GOOD_FORM &&
    current_phase.reps_completion_pct > THRESHOLDS.EXCELLENT_COMPLETION - 5;

  if (shouldIncrease) {
    return {
      type: 'increase_volume',
      priority: 'medium',
      title: 'Increase exercise intensity',
      description:
        'Patient is performing excellently. Consider increasing reps by 15-20% or progressing to harder variations.',
      reasoning:
        'Excellent adherence, good improvement, and consistently high form scores indicate readiness for progression.',
      action: {
        type: 'adjust_volume',
        exercise_ids: [],
        adjustment: 15, // +15%
      },
      metrics_reference: {
        current_adherence: Math.round(adherence),
        recent_improvement: Math.round(improvement * 10) / 10,
        avg_form_score: Math.round(formScore),
      },
    };
  }

  return null;
}

/**
 * Suggest focusing on form improvement when:
 * - Form scores are consistently low (<75%)
 * - Even with good adherence
 */
function checkImproveForm(metrics: PatientMetrics): ProgramSuggestion | null {
  const { weekly_metrics } = metrics;
  const formScore = getRecentFormScore(weekly_metrics, 3);
  const adherence = getRecentAdherence(weekly_metrics, 3);

  if (formScore < THRESHOLDS.ACCEPTABLE_FORM && adherence > THRESHOLDS.LOW_ADHERENCE) {
    return {
      type: 'improve_form_focus',
      priority: 'high',
      title: 'Focus on movement quality',
      description:
        'Consider adding form-focused exercises or reducing weight/resistance to improve technique. Quality over quantity.',
      reasoning:
        'Form scores have been consistently below 75%. Proper technique is crucial for injury prevention and optimal results.',
      action: {
        type: 'adjust_schedule',
        change_description: 'Add form-focused variations and reduce load by 20%',
      },
      metrics_reference: {
        current_adherence: Math.round(adherence),
        recent_improvement: calculateImprovement(weekly_metrics),
        avg_form_score: Math.round(formScore),
      },
    };
  }

  return null;
}

/**
 * Suggest adding rest days when:
 * - Adherence is too high (>100% somehow, or 7 days/week consistently)
 * - Form scores declining despite good adherence
 */
function checkAddRestDay(metrics: PatientMetrics): ProgramSuggestion | null {
  const { weekly_metrics } = metrics;

  if (weekly_metrics.length < 2) {
    return null;
  }

  const recentWeeks = weekly_metrics.slice(-2);
  const avgSessionsPerWeek =
    recentWeeks.reduce((sum, w) => sum + w.sessions_completed, 0) / recentWeeks.length;
  const formDeclining = isFormDeclining(weekly_metrics);

  // If doing 6-7 sessions per week consistently and form is declining
  if (avgSessionsPerWeek >= 6 && formDeclining) {
    return {
      type: 'add_rest_day',
      priority: 'medium',
      title: 'Add recovery days',
      description:
        'Patient is training intensively (6-7 days/week). Adding 1-2 rest days may improve recovery and form.',
      reasoning:
        'High training frequency with declining form scores suggests inadequate recovery time.',
      action: {
        type: 'adjust_schedule',
        change_description: 'Reduce to 5 sessions per week with planned rest days',
      },
      metrics_reference: {
        current_adherence: getRecentAdherence(weekly_metrics),
        recent_improvement: calculateImprovement(weekly_metrics),
        avg_form_score: getRecentFormScore(weekly_metrics),
      },
    };
  }

  return null;
}

/**
 * Suggest maintaining current program when everything is going well
 */
function checkMaintainCurrent(metrics: PatientMetrics): ProgramSuggestion | null {
  const { weekly_metrics } = metrics;
  const adherence = getRecentAdherence(weekly_metrics);
  const improvement = calculateImprovement(weekly_metrics);
  const formScore = getRecentFormScore(weekly_metrics);

  // Good adherence, good improvement, good form = maintain
  const isDoingWell =
    adherence >= THRESHOLDS.GOOD_ADHERENCE &&
    adherence < THRESHOLDS.EXCELLENT_ADHERENCE &&
    improvement >= THRESHOLDS.MINIMAL_IMPROVEMENT &&
    improvement < THRESHOLDS.EXCELLENT_IMPROVEMENT &&
    formScore >= THRESHOLDS.ACCEPTABLE_FORM;

  if (isDoingWell) {
    return {
      type: 'maintain_current',
      priority: 'low',
      title: 'Maintain current program',
      description:
        'Patient is progressing well with the current program. Continue for another 1-2 weeks before reassessing.',
      reasoning: 'Steady improvement with good adherence and acceptable form.',
      action: {
        type: 'adjust_schedule',
        change_description: 'No changes needed at this time',
      },
      metrics_reference: {
        current_adherence: Math.round(adherence),
        recent_improvement: Math.round(improvement * 10) / 10,
        avg_form_score: Math.round(formScore),
      },
    };
  }

  return null;
}

// ============================================================================
// Main Suggestion Engine
// ============================================================================

/**
 * Generate program suggestions for a patient based on their metrics
 */
export async function generateProgramSuggestions(
  patientId: string
): Promise<ProgramSuggestion[]> {
  const metrics = await getPatientMetrics(patientId);

  if (!metrics || metrics.weekly_metrics.length === 0) {
    return [];
  }

  const suggestions: ProgramSuggestion[] = [];

  // Run all suggestion checks
  const checks = [
    checkImproveForm(metrics), // Highest priority - safety/quality
    checkReduceVolume(metrics), // High priority - prevent injury
    checkAddRestDay(metrics), // Medium priority - recovery
    checkIncreaseVolume(metrics), // Medium priority - progression
    checkMaintainCurrent(metrics), // Low priority - default
  ];

  // Add non-null suggestions
  checks.forEach((suggestion) => {
    if (suggestion) {
      suggestions.push(suggestion);
    }
  });

  // Sort by priority
  const priorityOrder: Record<SuggestionPriority, number> = { high: 0, medium: 1, low: 2 };
  suggestions.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  return suggestions;
}

/**
 * Get a single top suggestion (highest priority)
 */
export async function getTopSuggestion(patientId: string): Promise<ProgramSuggestion | null> {
  const suggestions = await generateProgramSuggestions(patientId);
  return suggestions.length > 0 ? suggestions[0] : null;
}

/**
 * Format suggestion for display in the planner banner
 */
export function formatSuggestionBanner(suggestion: ProgramSuggestion): {
  title: string;
  description: string;
  action: string;
  variant: 'warning' | 'info' | 'success';
} {
  const variant =
    suggestion.priority === 'high' ? 'warning' : suggestion.priority === 'medium' ? 'info' : 'success';

  return {
    title: suggestion.title,
    description: suggestion.reasoning,
    action: getActionText(suggestion),
    variant,
  };
}

function getActionText(suggestion: ProgramSuggestion): string {
  switch (suggestion.type) {
    case 'reduce_volume':
      return 'Reduce reps by 25%';
    case 'increase_volume':
      return 'Increase reps by 15%';
    case 'improve_form_focus':
      return 'Add form-focused exercises';
    case 'add_rest_day':
      return 'Add rest days';
    case 'maintain_current':
      return 'Continue current program';
    default:
      return 'Review program';
  }
}
