/**
 * Patient Metrics Server Actions
 *
 * Server actions for fetching and managing patient metrics.
 * Called from the enhanced patient overview page.
 */

'use server';

import { getPatientMetrics, updatePatientMetrics, dismissAlert } from '@/lib/patients/metrics';
import type { PatientMetrics } from '@/types/patient-metrics';

/**
 * Fetch patient metrics for display
 */
export async function fetchPatientMetrics(patientId: string): Promise<PatientMetrics | null> {
  try {
    return await getPatientMetrics(patientId);
  } catch (error) {
    console.error(`Error fetching patient metrics for ${patientId}:`, error);
    return null;
  }
}

/**
 * Refresh patient metrics (trigger re-aggregation)
 */
export async function refreshPatientMetrics(
  patientId: string,
  workspaceId: string
): Promise<PatientMetrics | null> {
  try {
    return await updatePatientMetrics(patientId, workspaceId);
  } catch (error) {
    console.error(`Error refreshing patient metrics for ${patientId}:`, error);
    return null;
  }
}

/**
 * Dismiss a progress alert
 */
export async function dismissProgressAlert(
  patientId: string,
  alertIndex: number
): Promise<{ success: boolean; error?: string }> {
  try {
    await dismissAlert(patientId, alertIndex);
    return { success: true };
  } catch (error) {
    console.error(`Error dismissing alert for patient ${patientId}:`, error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to dismiss alert',
    };
  }
}
