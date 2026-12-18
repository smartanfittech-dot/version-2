import 'server-only';
import { adminDb } from '@/lib/firebase/admin';

import { allAppointments, patientDocs } from './paths';

/**
 * Conflict detection result
 */
export interface AppointmentConflict {
  appointmentId: string;
  patientName: string;
  patientUid: string;
  startTime: string;
  endTime: string;
}

/**
 * Parameters for conflict checking
 */
export interface ConflictCheckParams {
  doctorUid: string;
  physioUid: string | null;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  durationMinutes: number;
  excludeId: string | null; // Ignore this appointment ID (for rescheduling)
}

/**
 * Check if a time slot overlaps with existing appointments.
 * Returns conflict details if found, null otherwise.
 *
 * Logic:
 * - Query all appointments on same date for same doctor/physio
 * - Convert times to minutes since midnight for easy comparison
 * - Check for any time overlap
 *
 * @param params - Conflict check parameters
 * @returns Conflict details if overlap found, null otherwise
 */
export async function checkForConflicts(
  params: ConflictCheckParams
): Promise<AppointmentConflict | null> {
  const { doctorUid, physioUid, date, startTime, durationMinutes, excludeId } = params;

  // Calculate requested time range in minutes since midnight
  const requestedStart = timeToMinutes(startTime);
  const requestedEnd = requestedStart + durationMinutes;

  // Query appointments on same date for same doctor/physio
  // Across patients - a physio's clash can be with any of their patients.
  let query: FirebaseFirestore.Query = allAppointments()
    .where('date', '==', date)
    .where('status', 'in', ['scheduled', 'confirmed']); // Only check active appointments

  // Scope to doctor or physio
  if (physioUid) {
    query = query.where('physioUid', '==', physioUid);
  } else {
    query = query.where('doctorUid', '==', doctorUid);
  }

  const snapshot = await query.get();

  // Check each existing appointment for overlap
  for (const doc of patientDocs(snapshot)) {
    // Skip the appointment being rescheduled
    if (excludeId && doc.id === excludeId) {
      continue;
    }

    const appt = doc.data();
    const existingStart = timeToMinutes(appt.startTime);
    const existingEnd = existingStart + appt.durationMinutes;

    // Check for time overlap using standard interval overlap logic:
    // Two intervals [a1, a2] and [b1, b2] overlap if:
    // a1 < b2 AND b1 < a2
    const overlaps =
      requestedStart < existingEnd && existingStart < requestedEnd;

    if (overlaps) {
      // Fetch patient name for error message
      const patientDoc = await adminDb.collection('users').doc(appt.patientUid).get();
      const patientData = patientDoc.data();
      const patientName = patientData?.name || patientData?.email || 'Unknown patient';

      return {
        appointmentId: doc.id,
        patientName,
        patientUid: appt.patientUid,
        startTime: appt.startTime,
        endTime: minutesToTime(existingEnd),
      };
    }
  }

  return null;
}

/**
 * Convert HH:MM time string to minutes since midnight
 *
 * @param timeStr - Time in HH:MM format (e.g., "09:30")
 * @returns Minutes since midnight (e.g., 570 for 09:30)
 */
function timeToMinutes(timeStr: string): number {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * Convert minutes since midnight to HH:MM string
 *
 * @param minutes - Minutes since midnight
 * @returns Time in HH:MM format
 */
function minutesToTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/**
 * Get human-readable conflict message
 */
export function getConflictMessage(conflict: AppointmentConflict): string {
  return `Time slot already booked with ${conflict.patientName} (${conflict.startTime} - ${conflict.endTime})`;
}
