/**
 * Create Notifications (Server-side)
 *
 * Server-side utilities for creating notifications in Firestore.
 * Used by server actions and Cloud Functions.
 */

'use server';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import type {
  Notification,
  NotificationType,
  NotificationPriority,
  NotificationMetadata,
} from '@/types/notifications';

const NOTIFICATIONS_COLLECTION = 'notifications';

/**
 * Create a notification for a user
 */
export async function createNotification(
  recipientUid: string,
  recipientRole: 'physio' | 'doctor' | 'patient',
  type: NotificationType,
  title: string,
  message: string,
  metadata: NotificationMetadata,
  options?: {
    priority?: NotificationPriority;
    icon?: string;
    actionUrl?: string;
    actionLabel?: string;
    expiresInHours?: number;
  }
): Promise<string> {
  const notificationRef = adminDb
    .collection('users')
    .doc(recipientUid)
    .collection(NOTIFICATIONS_COLLECTION)
    .doc();

  const expiresAt = options?.expiresInHours
    ? (Timestamp.fromDate(new Date(Date.now() as any + options.expiresInHours * 60 * 60 * 1000)) as any)
    : undefined;

  const notification: Omit<Notification, 'id'> = {
    type,
    priority: options?.priority || 'normal',
    recipient_uid: recipientUid,
    recipient_role: recipientRole,
    title,
    message,
    icon: options?.icon,
    action_url: options?.actionUrl,
    action_label: options?.actionLabel,
    metadata,
    read: false,
    dismissed: false,
    created_at: Timestamp.now() as any,
    expires_at: expiresAt,
  };

  await notificationRef.set(notification);

  return notificationRef.id;
}

/**
 * Create upcoming meeting notification
 */
export async function createUpcomingMeetingNotification(
  recipientUid: string,
  recipientRole: 'physio' | 'doctor',
  appointmentId: string,
  patientId: string,
  patientName: string,
  meetingTime: Date,
  meetingType: 'first_assessment' | 'session' | 'review' | 'video'
): Promise<string> {
  const minutesUntil = Math.round((meetingTime.getTime() - Date.now()) / (1000 * 60));

  return createNotification(
    recipientUid,
    recipientRole,
    'upcoming_meeting',
    `Upcoming meeting in ${minutesUntil} minutes`,
    `${meetingType === 'first_assessment' ? 'First assessment' : 'Session'} with ${patientName}`,
    {
      type: 'upcoming_meeting',
      appointment_id: appointmentId,
      patient_id: patientId,
      patient_name: patientName,
      meeting_time: Timestamp.fromDate(meetingTime) as any,
      minutes_until: minutesUntil,
      meeting_type: meetingType,
    },
    {
      priority: minutesUntil <= 5 ? 'urgent' : minutesUntil <= 10 ? 'high' : 'normal',
      icon: '📅',
      actionUrl: `/dashboard/physio/calendar`,
      actionLabel: 'View calendar',
    }
  );
}

/**
 * Create new join request notification
 */
export async function createJoinRequestNotification(
  physioUid: string,
  patientId: string,
  patientName: string,
  patientEmail?: string
): Promise<string> {
  return createNotification(
    physioUid,
    'physio',
    'new_join_request',
    'New patient join request',
    `${patientName} wants to join your practice`,
    {
      type: 'new_join_request',
      patient_id: patientId,
      patient_name: patientName,
      patient_email: patientEmail,
      requested_at: Timestamp.now() as any,
    },
    {
      priority: 'high',
      icon: '👋',
      actionUrl: `/dashboard/physio/join-requests`,
      actionLabel: 'Review request',
      expiresInHours: 168, // 1 week
    }
  );
}

/**
 * Confirms an annotated frame actually sent, for the physio who sent it - the
 * UI's own toast self-dismisses after a few seconds, so this is what lets them
 * find "yes, that went to Priya" again later from the notification bell.
 */
export async function createAnnotationSentNotification(
  physioUid: string,
  patientId: string,
  patientName: string,
  sessionId: string,
  exerciseId: string
): Promise<string> {
  return createNotification(
    physioUid,
    'physio',
    'annotation_sent',
    `Annotation sent to ${patientName}`,
    `Your marked-up frame reached ${patientName}'s app.`,
    {
      type: 'annotation_sent',
      patient_id: patientId,
      patient_name: patientName,
      session_id: sessionId,
      exercise_id: exerciseId,
    },
    {
      priority: 'low',
      icon: '✅',
      actionUrl: `/dashboard/physio/patients/${patientId}`,
      actionLabel: 'View patient',
      expiresInHours: 72,
    }
  );
}

/**
 * Create new message notification
 */
export async function createNewMessageNotification(
  recipientUid: string,
  recipientRole: 'physio' | 'doctor' | 'patient',
  channelId: string,
  senderId: string,
  senderName: string,
  messagePreview: string,
  hasAttachments: boolean
): Promise<string> {
  return createNotification(
    recipientUid,
    recipientRole,
    'new_message',
    `New message from ${senderName}`,
    messagePreview,
    {
      type: 'new_message',
      channel_id: channelId,
      sender_id: senderId,
      sender_name: senderName,
      message_preview: messagePreview,
      has_attachments: hasAttachments,
    },
    {
      priority: 'normal',
      icon: '💬',
      actionUrl: `/dashboard/physio/messages?channel=${channelId}`,
      actionLabel: 'View message',
      expiresInHours: 24,
    }
  );
}

/**
 * Create session completed notification
 */
export async function createSessionCompletedNotification(
  physioUid: string,
  sessionId: string,
  patientId: string,
  patientName: string,
  exercisesCompleted: number,
  formScore?: number
): Promise<string> {
  return createNotification(
    physioUid,
    'physio',
    'session_completed',
    `${patientName} completed a session`,
    `${exercisesCompleted} exercises completed${formScore ? `, avg form: ${formScore}%` : ''}`,
    {
      type: 'session_completed',
      session_id: sessionId,
      patient_id: patientId,
      patient_name: patientName,
      exercises_completed: exercisesCompleted,
      form_score: formScore,
    },
    {
      priority: 'normal',
      icon: '✅',
      actionUrl: `/dashboard/physio/sessions/${sessionId}`,
      actionLabel: 'View session',
      expiresInHours: 72, // 3 days
    }
  );
}

/**
 * Create patient alert notification
 */
export async function createPatientAlertNotification(
  physioUid: string,
  patientId: string,
  patientName: string,
  alertType: 'pain' | 'low_form' | 'missed_sessions' | 'plateau',
  severity: 'low' | 'medium' | 'high'
): Promise<string> {
  const titles = {
    pain: 'Patient reported pain',
    low_form: 'Low form scores detected',
    missed_sessions: 'Missed sessions alert',
    plateau: 'Progress plateau detected',
  };

  const messages = {
    pain: `${patientName} reported pain during their last session`,
    low_form: `${patientName}'s form scores have been consistently low`,
    missed_sessions: `${patientName} has missed multiple sessions this week`,
    plateau: `${patientName}'s progress has plateaued - consider adjusting program`,
  };

  return createNotification(
    physioUid,
    'physio',
    'patient_alert',
    titles[alertType],
    messages[alertType],
    {
      type: 'patient_alert',
      patient_id: patientId,
      patient_name: patientName,
      alert_type: alertType,
      severity,
    },
    {
      priority: severity === 'high' ? 'high' : 'normal',
      icon: '⚠️',
      actionUrl: `/dashboard/physio/patients/${patientId}`,
      actionLabel: 'View patient',
      expiresInHours: 48,
    }
  );
}

/**
 * Create program change notification
 */
export async function createProgramChangeNotification(
  patientUid: string,
  recipientRole: 'patient',
  physioId: string,
  exerciseCount: number,
  customMessage?: string
): Promise<string> {
  return createNotification(
    patientUid,
    recipientRole,
    'program_change',
    'Your exercise program has been updated',
    customMessage || `Your physiotherapist has updated your program with ${exerciseCount} exercises`,
    {
      type: 'program_change',
      physio_id: physioId,
      exercise_count: exerciseCount,
      custom_message: customMessage,
    } as any,
    {
      priority: 'normal',
      icon: '📋',
      actionUrl: `/dashboard/patient/program`,
      actionLabel: 'View program',
      expiresInHours: 168, // 1 week
    }
  );
}

/**
 * Mark notification as read
 */
export async function markNotificationAsRead(
  userId: string,
  notificationId: string
): Promise<void> {
  await adminDb
    .collection('users')
    .doc(userId)
    .collection(NOTIFICATIONS_COLLECTION)
    .doc(notificationId)
    .update({
      read: true,
      read_at: Timestamp.now() as any,
    });
}

/**
 * Dismiss notification
 */
export async function dismissNotification(
  userId: string,
  notificationId: string
): Promise<void> {
  await adminDb
    .collection('users')
    .doc(userId)
    .collection(NOTIFICATIONS_COLLECTION)
    .doc(notificationId)
    .update({
      dismissed: true,
      dismissed_at: Timestamp.now() as any,
    });
}

/**
 * Clean up expired notifications (run as scheduled task)
 */
export async function cleanupExpiredNotifications(): Promise<number> {
  const now = Timestamp.now() as any;
  let deletedCount = 0;

  // Query all users (in production, this should be paginated)
  const usersSnapshot = await adminDb.collection('users').get();

  for (const userDoc of usersSnapshot.docs) {
    const notificationsSnapshot = await userDoc.ref
      .collection(NOTIFICATIONS_COLLECTION)
      .where('expires_at', '<=', now)
      .get();

    for (const notificationDoc of notificationsSnapshot.docs) {
      await notificationDoc.ref.delete();
      deletedCount++;
    }
  }

  return deletedCount;
}
