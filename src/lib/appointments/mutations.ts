import 'server-only';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { checkForConflicts, getConflictMessage } from './conflicts';
import { generateRecurringSeries } from './recurring';
import { findAppointmentRef, patientAppointments } from './paths';
import type {
  Appointment,
  AppointmentDraft,
  AppointmentNotification,
  AppointmentType,
  CreateAppointmentResult,
} from './schema';

/** The appointment's document, or a "not found" error - never a silent no-op. */
async function requireAppointmentRef(id: string) {
  const ref = await findAppointmentRef(id);
  if (!ref) throw new AppointmentError('Appointment not found.');
  return ref;
}

/**
 * Custom error for appointment operations
 */
export class AppointmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppointmentError';
  }
}

/**
 * Create appointment(s). Returns count and first ID.
 * Supports one-time and recurring appointments.
 *
 * Process:
 * 1. Generate dates (single or series)
 * 2. Check conflicts for all dates
 * 3. Create documents in batch
 * 4. Send notifications to patient
 *
 * @param createdBy - UID of user creating the appointment
 * @param draft - Appointment draft data
 * @returns Result with count and first appointment ID
 */
export async function createAppointment(
  createdBy: string,
  draft: AppointmentDraft
): Promise<CreateAppointmentResult> {
  // Generate dates (single or series)
  const dates = generateRecurringSeries(draft.date, draft.recurrence);

  if (dates.length === 0) {
    throw new AppointmentError('No valid dates generated.');
  }

  // Check conflicts for all dates
  for (const date of dates) {
    const conflict = await checkForConflicts({
      doctorUid: draft.doctorUid,
      physioUid: draft.physioUid,
      date,
      startTime: draft.startTime,
      durationMinutes: draft.durationMinutes,
      excludeId: null,
    });

    if (conflict) {
      throw new AppointmentError(
        `Conflict on ${date}: ${getConflictMessage(conflict)}`
      );
    }
  }

  // Create documents
  const batch = adminDb.batch();
  // Stored under the patient: users/{patientUid}/appointments/{id}.
  const appointments = patientAppointments(draft.patientUid);
  const seriesId = dates.length > 1 ? appointments.doc().id : null;
  let firstId = '';

  const now = Timestamp.now();

  for (let i = 0; i < dates.length; i++) {
    const ref = appointments.doc();
    if (i === 0) firstId = ref.id;

    const appointment: Omit<Appointment, 'id'> = {
      // Its own id, so it can be found without knowing the patient.
      appointmentId: ref.id,
      patientUid: draft.patientUid,
      doctorUid: draft.doctorUid,
      physioUid: draft.physioUid,
      date: dates[i],
      startTime: draft.startTime,
      durationMinutes: draft.durationMinutes,
      type: draft.type,
      status: 'scheduled',
      noteForPatient: draft.noteForPatient || '',
      seriesId,
      recurrence: seriesId ? draft.recurrence : null,
      notifyPatient: draft.notifyPatient,
      notificationsSent: { '24hr': false, '2hr': false, 'missed': false },
      createdAt: now,
      createdBy,
      updatedAt: now,
      cancelledAt: null,
      cancelledBy: null,
      cancellationReason: null,
    };

    batch.set(ref, appointment);
  }

  await batch.commit();

  // Send notification to patient
  if (draft.notifyPatient) {
    await createAppointmentNotification(draft.patientUid, {
      type: 'appointment_scheduled',
      appointmentId: firstId,
      appointmentDate: draft.date,
      appointmentTime: draft.startTime,
      appointmentType: draft.type,
      practitionerUid: draft.physioUid || draft.doctorUid,
      count: dates.length,
    }).catch(err =>
      console.error('[appointments] Failed to create notification', err)
    );
  }

  // Create patient intake form request if this is a first assessment
  if (draft.type === 'first_assessment' && draft.physioUid) {
    const { createIntakeFormRequest } = await import('@/lib/assessments/patientIntake');
    await createIntakeFormRequest(
      draft.patientUid,
      firstId,
      draft.date,
      draft.physioUid
    ).catch(err =>
      console.error('[appointments] Failed to create intake form request', err)
    );
  }

  return { count: dates.length, firstId, seriesId };
}

/**
 * Update appointment fields.
 * If date/time changed, checks for conflicts.
 *
 * @param id - Appointment ID
 * @param updatedBy - UID of user updating the appointment
 * @param updates - Partial appointment data to update
 */
export async function updateAppointment(
  id: string,
  updatedBy: string,
  updates: Partial<Omit<Appointment, 'id' | 'createdAt' | 'createdBy'>>
): Promise<void> {
  // Get current appointment
  const ref = await requireAppointmentRef(id);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new AppointmentError('Appointment not found.');
  }

  const current = doc.data() as Appointment;

  // If date/time changed, check conflicts
  if (updates.date || updates.startTime || updates.durationMinutes) {
    const conflict = await checkForConflicts({
      doctorUid: current.doctorUid,
      physioUid: current.physioUid,
      date: updates.date || current.date,
      startTime: updates.startTime || current.startTime,
      durationMinutes: updates.durationMinutes || current.durationMinutes,
      excludeId: id, // Ignore this appointment
    });

    if (conflict) {
      throw new AppointmentError(getConflictMessage(conflict));
    }

    // If rescheduled, send notification
    if (current.notifyPatient && (updates.date || updates.startTime)) {
      await createAppointmentNotification(current.patientUid, {
        type: 'appointment_rescheduled',
        appointmentId: id,
        appointmentDate: updates.date || current.date,
        appointmentTime: updates.startTime || current.startTime,
        appointmentType: current.type,
        practitionerUid: current.physioUid || current.doctorUid,
      }).catch(err =>
        console.error('[appointments] Failed to create rescheduled notification', err)
      );
    }
  }

  // Update document
  await ref.update({
    ...updates,
    updatedAt: Timestamp.now(),
  });
}

/**
 * Mark appointment as cancelled.
 * Sends notification to patient.
 *
 * @param id - Appointment ID
 * @param cancelledBy - UID of user cancelling the appointment
 * @param reason - Optional cancellation reason
 */
export async function cancelAppointment(
  id: string,
  cancelledBy: string,
  reason?: string
): Promise<void> {
  const ref = await requireAppointmentRef(id);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new AppointmentError('Appointment not found.');
  }

  const appointment = doc.data() as Appointment;

  await ref.update({
    status: 'cancelled',
    cancelledAt: Timestamp.now(),
    cancelledBy,
    cancellationReason: reason || null,
    updatedAt: Timestamp.now(),
  });

  // Send notification to patient
  if (appointment.notifyPatient) {
    await createAppointmentNotification(appointment.patientUid, {
      type: 'appointment_cancelled',
      appointmentId: id,
      appointmentDate: appointment.date,
      appointmentTime: appointment.startTime,
      appointmentType: appointment.type,
      practitionerUid: appointment.physioUid || appointment.doctorUid,
      reason,
    }).catch(err =>
      console.error('[appointments] Failed to create cancellation notification', err)
    );
  }
}

/**
 * Mark appointment as confirmed.
 * Called when patient acknowledges the appointment.
 *
 * @param id - Appointment ID
 */
export async function confirmAppointment(id: string): Promise<void> {
  await (await requireAppointmentRef(id)).update({
    status: 'confirmed',
    updatedAt: Timestamp.now(),
  });
}

/**
 * Mark appointment as completed.
 *
 * @param id - Appointment ID
 */
export async function completeAppointment(id: string): Promise<void> {
  await (await requireAppointmentRef(id)).update({
    status: 'completed',
    updatedAt: Timestamp.now(),
  });
}

/**
 * Undo a visit marked completed by mistake - back to scheduled, as if it
 * had not happened yet.
 *
 * @param id - Appointment ID
 */
export async function uncompleteAppointment(id: string): Promise<void> {
  await (await requireAppointmentRef(id)).update({
    status: 'scheduled',
    updatedAt: Timestamp.now(),
  });
}

/**
 * Mark appointment as missed (no-show).
 * Sends notification to patient.
 *
 * @param id - Appointment ID
 */
export async function markAppointmentMissed(id: string): Promise<void> {
  const ref = await requireAppointmentRef(id);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new AppointmentError('Appointment not found.');
  }

  const appointment = doc.data() as Appointment;

  await ref.update({
    status: 'missed',
    updatedAt: Timestamp.now(),
  });

  // Send notification to patient
  if (appointment.notifyPatient) {
    await createAppointmentNotification(appointment.patientUid, {
      type: 'appointment_missed',
      appointmentId: id,
      appointmentDate: appointment.date,
      appointmentTime: appointment.startTime,
      appointmentType: appointment.type,
      practitionerUid: appointment.physioUid || appointment.doctorUid,
    }).catch(err =>
      console.error('[appointments] Failed to create missed notification', err)
    );
  }
}

/**
 * Create notification in users/{uid}/notifications subcollection.
 * Mobile app listens to this collection for in-app notifications.
 *
 * @param patientUid - Patient's UID
 * @param params - Notification parameters
 */
async function createAppointmentNotification(
  patientUid: string,
  params: {
    type: AppointmentNotification['type'];
    appointmentId: string;
    appointmentDate: string;
    appointmentTime: string;
    appointmentType: AppointmentType;
    practitionerUid: string;
    count?: number;
    reason?: string;
  }
): Promise<void> {
  // Get practitioner name
  const practitionerDoc = await adminDb
    .collection(params.practitionerUid.includes('physio') ? 'physios' : 'doctors')
    .doc(params.practitionerUid)
    .get();

  const practitionerName = practitionerDoc.exists
    ? practitionerDoc.data()?.name || 'your practitioner'
    : 'your practitioner';

  // Format date for display
  const dateObj = new Date(`${params.appointmentDate}T${params.appointmentTime}`);
  const formattedDate = dateObj.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  // Build title and message based on type
  let title = '';
  let message = '';

  const typeLabels: Record<AppointmentType, string> = {
    first_assessment: 'Initial Assessment',
    general_assessment: 'General Assessment',
    session: 'Therapy Session',
    review: 'Progress Review',
    video: 'Video Consultation',
  };

  const typeLabel = typeLabels[params.appointmentType];

  switch (params.type) {
    case 'appointment_scheduled':
      title = params.count && params.count > 1
        ? `${params.count} Appointments Scheduled`
        : 'Appointment Scheduled';
      message = `Your ${typeLabel.toLowerCase()} with ${practitionerName} is scheduled for ${formattedDate} at ${params.appointmentTime}.`;
      break;

    case 'appointment_reminder_24hr':
      title = 'Tomorrow\'s Appointment';
      message = `Reminder: ${typeLabel} with ${practitionerName} tomorrow at ${params.appointmentTime}.`;
      break;

    case 'appointment_reminder_2hr':
      title = 'Upcoming Appointment';
      message = `Your ${typeLabel.toLowerCase()} with ${practitionerName} starts in 2 hours at ${params.appointmentTime}.`;
      break;

    case 'appointment_cancelled':
      title = 'Appointment Cancelled';
      message = `Your ${typeLabel.toLowerCase()} on ${formattedDate} at ${params.appointmentTime} has been cancelled${params.reason ? `: ${params.reason}` : '.'}`;
      break;

    case 'appointment_rescheduled':
      title = 'Appointment Rescheduled';
      message = `Your appointment has been rescheduled to ${formattedDate} at ${params.appointmentTime}.`;
      break;

    case 'appointment_missed':
      title = 'Missed Appointment';
      message = `It looks like you missed your ${typeLabel.toLowerCase()} with ${practitionerName}. Please contact your clinic to reschedule.`;
      break;
  }

  // Create notification document
  const notificationRef = adminDb
    .collection('users')
    .doc(patientUid)
    .collection('notifications')
    .doc();

  const notification: Omit<AppointmentNotification, 'id'> = {
    type: params.type,
    appointmentId: params.appointmentId,
    title,
    message,
    read: false,
    createdAt: Timestamp.now(),
    appointmentDate: params.appointmentDate,
    appointmentTime: params.appointmentTime,
    appointmentType: params.appointmentType,
    practitionerName,
  };

  await notificationRef.set(notification);
}
