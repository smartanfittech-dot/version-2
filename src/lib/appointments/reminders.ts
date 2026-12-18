/**
 * Appointment Reminder System
 *
 * Sends in-app notifications to patients for appointment reminders.
 * Creates notifications in users/{uid}/notifications subcollection.
 */

import { adminDb } from '@/lib/firebase/admin';
import { allAppointments, findAppointmentRef, patientDocs } from './paths';
import type { Appointment, AppointmentNotification } from './schema';
import { Timestamp } from 'firebase-admin/firestore';

/**
 * Send an appointment reminder notification to a patient.
 *
 * @param appointmentId - The appointment ID
 * @param type - Type of reminder: '24hr', '2hr', 'missed', or 'manual'
 */
/**
 * The notification type the patient's app receives for each kind of reminder.
 * A manual reminder is still a reminder about an upcoming visit, so it goes out
 * as the standard one rather than as a type the app would not recognise.
 */
const NOTIFICATION_TYPE: Record<
  '24hr' | '2hr' | 'missed' | 'manual',
  AppointmentNotification['type']
> = {
  '24hr': 'appointment_reminder_24hr',
  '2hr': 'appointment_reminder_2hr',
  missed: 'appointment_missed',
  manual: 'appointment_reminder_24hr',
};

export async function sendAppointmentReminder(
  appointmentId: string,
  type: '24hr' | '2hr' | 'missed' | 'manual'
): Promise<void> {
  // Fetch the appointment
  const appointmentRef = await findAppointmentRef(appointmentId);
  const appointmentDoc = appointmentRef ? await appointmentRef.get() : null;

  if (!appointmentRef || !appointmentDoc?.exists) {
    throw new Error('Appointment not found.');
  }

  const appointment = appointmentDoc.data() as Appointment;

  // Skip if already sent (except for manual reminders)
  if (type !== 'manual' && appointment.notificationsSent?.[type]) {
    return; // Already sent this reminder
  }

  // Fetch patient info
  const patientDoc = await adminDb.collection('users').doc(appointment.patientUid).get();
  const patientData = patientDoc.data();
  const patientName = patientData?.name || patientData?.email || 'Patient';

  // Fetch practitioner info (physio or doctor)
  const practitionerUid = appointment.physioUid || appointment.doctorUid;
  const practitionerDoc = await adminDb.collection('users').doc(practitionerUid).get();
  const practitionerData = practitionerDoc.data();
  const practitionerName = practitionerData?.name || 'Your practitioner';

  // Build notification content
  const { title, message } = buildNotificationContent(
    type,
    appointment,
    patientName,
    practitionerName
  );

  // Create notification document
  const notificationRef = adminDb
    .collection('users')
    .doc(appointment.patientUid)
    .collection('notifications')
    .doc();

  const notification: Omit<AppointmentNotification, 'id'> = {
    type: NOTIFICATION_TYPE[type],
    appointmentId: appointment.id,
    title,
    message,
    read: false,
    createdAt: Timestamp.now(),
    // Appointment snapshot
    appointmentDate: appointment.date,
    appointmentTime: appointment.startTime,
    appointmentType: appointment.type,
    practitionerName,
  };

  await notificationRef.set(notification);

  // Update appointment to mark reminder as sent (except manual)
  if (type !== 'manual') {
    await appointmentRef
      .update({
        [`notificationsSent.${type}`]: true,
      });
  }
}

/**
 * Build notification title and message based on reminder type.
 */
function buildNotificationContent(
  type: '24hr' | '2hr' | 'missed' | 'manual',
  appointment: Appointment,
  patientName: string,
  practitionerName: string
): { title: string; message: string } {
  const dateStr = formatAppointmentDate(appointment.date);
  const timeStr = appointment.startTime;
  const typeLabel = formatAppointmentType(appointment.type);

  switch (type) {
    case '24hr':
      return {
        title: 'Appointment Reminder',
        message: `Your ${typeLabel} with ${practitionerName} is scheduled for tomorrow at ${timeStr}.`,
      };

    case '2hr':
      return {
        title: 'Appointment Starting Soon',
        message: `Your ${typeLabel} with ${practitionerName} starts in 2 hours at ${timeStr}. See you soon!`,
      };

    case 'missed':
      return {
        title: 'Missed Appointment',
        message: `We missed you at your ${typeLabel} on ${dateStr}. Please contact ${practitionerName} to reschedule.`,
      };

    case 'manual':
      return {
        title: 'Appointment Reminder',
        message: `Reminder: You have a ${typeLabel} with ${practitionerName} scheduled for ${dateStr} at ${timeStr}.`,
      };

    default:
      return {
        title: 'Appointment Notification',
        message: `You have an appointment scheduled.`,
      };
  }
}

/**
 * Format appointment date for display.
 */
function formatAppointmentDate(dateStr: string): string {
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

/**
 * Format appointment type for display.
 */
function formatAppointmentType(type: string): string {
  return type
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Get appointments that need 24-hour reminders.
 * Called by scheduled job to find appointments starting tomorrow.
 */
export async function getAppointmentsNeeding24hrReminders(): Promise<Appointment[]> {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = formatDateForQuery(tomorrow);

  const snapshot = await allAppointments()
    .where('date', '==', tomorrowStr)
    .where('status', 'in', ['scheduled', 'confirmed'])
    .get();

  return patientDocs(snapshot)
    .map((doc) => ({ id: doc.id, ...doc.data() } as Appointment))
    .filter((appt) => !appt.notificationsSent?.['24hr']);
}

/**
 * Get appointments that need 2-hour reminders.
 * Called by scheduled job to find appointments starting in 2 hours.
 */
export async function getAppointmentsNeeding2hrReminders(): Promise<Appointment[]> {
  const now = new Date();
  const todayStr = formatDateForQuery(now);

  // Get all today's appointments
  const snapshot = await allAppointments()
    .where('date', '==', todayStr)
    .where('status', 'in', ['scheduled', 'confirmed'])
    .get();

  const currentTime = now.getHours() * 60 + now.getMinutes();
  const twoHoursFromNow = currentTime + 120;

  return patientDocs(snapshot)
    .map((doc) => ({ id: doc.id, ...doc.data() } as Appointment))
    .filter((appt) => {
      if (appt.notificationsSent?.['2hr']) return false;

      const [hours, minutes] = appt.startTime.split(':').map(Number);
      const apptTime = hours * 60 + minutes;

      // Check if appointment is between 1.5 and 2.5 hours from now
      return apptTime >= twoHoursFromNow - 30 && apptTime <= twoHoursFromNow + 30;
    });
}

/**
 * Get appointments that were missed (status still scheduled/confirmed but time passed).
 * Called by scheduled job to find appointments that should have happened.
 */
export async function getMissedAppointments(): Promise<Appointment[]> {
  const now = new Date();
  const todayStr = formatDateForQuery(now);

  // Get today's appointments
  const snapshot = await allAppointments()
    .where('date', '==', todayStr)
    .where('status', 'in', ['scheduled', 'confirmed'])
    .get();

  const currentTime = now.getHours() * 60 + now.getMinutes();

  return patientDocs(snapshot)
    .map((doc) => ({ id: doc.id, ...doc.data() } as Appointment))
    .filter((appt) => {
      if (appt.notificationsSent?.['missed']) return false;

      const [hours, minutes] = appt.startTime.split(':').map(Number);
      const apptTime = hours * 60 + minutes;
      const endTime = apptTime + appt.durationMinutes;

      // Check if appointment end time has passed
      return endTime < currentTime;
    });
}

/**
 * Format date as YYYY-MM-DD for Firestore queries.
 */
function formatDateForQuery(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
