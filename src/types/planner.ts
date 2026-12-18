/**
 * Program Planner Type Definitions
 *
 * Types for the visual program planner feature.
 */

import type { Timestamp } from 'firebase/firestore';

/**
 * Program suggestion types
 */
export type SuggestionType =
  | 'increase_volume'
  | 'decrease_volume'
  | 'swap_exercise'
  | 'add_variety'
  | 'progression'
  | 'rest_day';

/**
 * Program suggestion from AI analysis
 */
export interface ProgramSuggestion {
  id: string;
  type: SuggestionType;
  description: string;
  reason: string;
  affected_exercises?: string[];
  recommended_exercises?: string[];
  priority: 'low' | 'medium' | 'high';
  created_at: Timestamp;
}

/**
 * Planner state (saved per physio)
 */
export interface PlannerState {
  physio_id: string;
  last_viewed_patient?: string;
  sidebar_collapsed: boolean;
  active_filters: {
    muscle_groups: string[];
    difficulty: ('beginner' | 'intermediate' | 'advanced')[];
  };
  custom_templates: string[];
  updated_at: Timestamp;
}

/**
 * Program template
 */
export interface ProgramTemplate {
  id: string;
  name: string;
  description?: string;
  created_by: string;
  workspace_id: string;
  weekly_program: {
    day_of_week: number; // 0-6 (Monday-Sunday)
    exercises: {
      exercise_id: string;
      sets: number;
      reps: number;
      duration_sec?: number;
      notes?: string;
    }[];
  }[];
  tags: string[];
  usage_count: number;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/**
 * Patient program assignment
 */
export interface PatientProgram {
  id: string;
  patient_id: string;
  physio_id: string;
  workspace_id: string;
  week_start: string; // YYYY-MM-DD (Monday)
  daily_programs: {
    date: string; // YYYY-MM-DD
    day_of_week: string;
    exercises: {
      exercise_id: string;
      name: string;
      sets: number;
      reps: number;
      duration_sec?: number;
      notes?: string;
      completed?: boolean;
      completed_at?: Timestamp;
    }[];
  }[];
  template_id?: string;
  notes?: string;
  notified_at?: Timestamp;
  created_at: Timestamp;
  updated_at: Timestamp;
}
