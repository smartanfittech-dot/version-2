import { Timestamp } from 'firebase/firestore';

/**
 * Notification Types
 *
 * Type definitions for the real-time notification system.
 * Supports upcoming meetings, join requests, messages, and other events.
 */

// ============================================================================
// Notification Types
// ============================================================================

export type NotificationType =
  | 'upcoming_meeting'
  | 'new_join_request'
  | 'new_message'
  | 'session_completed'
  | 'patient_alert'
  | 'program_change'
  | 'form_issue'
  | 'annotation_sent';

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface Notification {
  id: string;
  type: NotificationType;
  priority: NotificationPriority;

  // Recipient
  recipient_uid: string;
  recipient_role: 'physio' | 'doctor' | 'patient';

  // Content
  title: string;
  message: string;
  icon?: string; // Icon name or emoji

  // Action
  action_url?: string; // Where to navigate when clicked
  action_label?: string; // CTA button label

  // Metadata
  metadata: NotificationMetadata;

  // State
  read: boolean;
  read_at?: Timestamp;
  dismissed: boolean;
  dismissed_at?: Timestamp;

  // Timestamps
  created_at: Timestamp;
  expires_at?: Timestamp; // Optional expiration time
}

export type NotificationMetadata =
  | UpcomingMeetingMetadata
  | JoinRequestMetadata
  | MessageMetadata
  | SessionMetadata
  | AlertMetadata
  | ProgramChangeMetadata
  | AnnotationSentMetadata;

export interface UpcomingMeetingMetadata {
  type: 'upcoming_meeting';
  appointment_id: string;
  patient_id?: string;
  patient_name: string;
  meeting_time: Timestamp;
  minutes_until: number;
  meeting_type: 'first_assessment' | 'session' | 'review' | 'video';
}

export interface JoinRequestMetadata {
  type: 'new_join_request';
  patient_id: string;
  patient_name: string;
  patient_email?: string;
  requested_at: Timestamp;
}

export interface MessageMetadata {
  type: 'new_message';
  channel_id: string;
  sender_id: string;
  sender_name: string;
  message_preview: string;
  has_attachments: boolean;
}

export interface SessionMetadata {
  type: 'session_completed';
  session_id: string;
  patient_id: string;
  patient_name: string;
  exercises_completed: number;
  form_score?: number;
}

export interface AlertMetadata {
  type: 'patient_alert';
  patient_id: string;
  patient_name: string;
  alert_type: 'pain' | 'low_form' | 'missed_sessions' | 'plateau';
  severity: 'low' | 'medium' | 'high';
}

export interface ProgramChangeMetadata {
  type: 'program_change';
  patient_id: string;
  patient_name: string;
  change_type: 'volume_adjusted' | 'exercise_swapped' | 'phase_progressed';
}

/** Confirms a marked-up frame actually reached the named patient - for the physio who sent it, not the patient. */
export interface AnnotationSentMetadata {
  type: 'annotation_sent';
  patient_id: string;
  patient_name: string;
  session_id: string;
  exercise_id: string;
}

// ============================================================================
// Notification Settings
// ============================================================================

export interface NotificationSettings {
  user_id: string;

  // Channel preferences
  channels: {
    in_app: boolean; // Toast notifications
    sound: boolean; // Play sound
    push: boolean; // Browser push notifications
    email: boolean; // Email notifications
  };

  // Type-specific preferences
  types: {
    upcoming_meeting: {
      enabled: boolean;
      remind_minutes: number[]; // e.g., [30, 10, 5] minutes before
      sound: boolean;
    };
    new_join_request: {
      enabled: boolean;
      sound: boolean;
    };
    new_message: {
      enabled: boolean;
      sound: boolean;
      only_mentions: boolean;
    };
    session_completed: {
      enabled: boolean;
      sound: boolean;
    };
    patient_alert: {
      enabled: boolean;
      sound: boolean;
      min_severity: 'low' | 'medium' | 'high';
    };
  };

  // Quiet hours
  quiet_hours: {
    enabled: boolean;
    start_hour: number; // 0-23
    end_hour: number; // 0-23
  };

  updated_at: Timestamp;
}

// ============================================================================
// Notification Events (Real-time)
// ============================================================================

export interface NotificationEvent {
  type: 'new_notification' | 'notification_updated' | 'notification_deleted';
  notification: Notification;
  timestamp: Timestamp;
}

// ============================================================================
// UI/Presentation Models
// ============================================================================

export interface NotificationToast {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  icon: React.ReactNode;
  variant: 'info' | 'success' | 'warning' | 'error';
  action?: {
    label: string;
    onClick: () => void;
  };
  duration: number; // milliseconds
  dismissible: boolean;
}

export interface NotificationBadgeCount {
  total: number;
  unread: number;
  by_type: Record<NotificationType, number>;
}

// ============================================================================
// Sound Configuration
// ============================================================================

export type NotificationSoundType =
  | 'default'
  | 'message'
  | 'meeting'
  | 'alert'
  | 'success';

export interface NotificationSound {
  type: NotificationSoundType;
  file_path: string; // e.g., "/sounds/notification-default.mp3"
  volume: number; // 0-1
}

export const NOTIFICATION_SOUNDS: Record<NotificationSoundType, NotificationSound> = {
  default: {
    type: 'default',
    file_path: '/sounds/notification-default.mp3',
    volume: 0.5,
  },
  message: {
    type: 'message',
    file_path: '/sounds/message.mp3',
    volume: 0.4,
  },
  meeting: {
    type: 'meeting',
    file_path: '/sounds/meeting-reminder.mp3',
    volume: 0.6,
  },
  alert: {
    type: 'alert',
    file_path: '/sounds/alert.mp3',
    volume: 0.7,
  },
  success: {
    type: 'success',
    file_path: '/sounds/success.mp3',
    volume: 0.3,
  },
};

// ============================================================================
// Firestore Document Types
// ============================================================================

export interface NotificationDocument {
  // Firestore path: users/{userId}/notifications/{notificationId}
  id: string;
  type: NotificationType;
  priority: NotificationPriority;
  recipient_uid: string;
  recipient_role: 'physio' | 'doctor' | 'patient';
  title: string;
  message: string;
  icon?: string;
  action_url?: string;
  action_label?: string;
  metadata: NotificationMetadata;
  read: boolean;
  read_at?: Timestamp;
  dismissed: boolean;
  dismissed_at?: Timestamp;
  created_at: Timestamp;
  expires_at?: Timestamp;
}

export interface NotificationSettingsDocument {
  // Firestore path: users/{userId}/settings/notifications
  user_id: string;
  channels: NotificationSettings['channels'];
  types: NotificationSettings['types'];
  quiet_hours: NotificationSettings['quiet_hours'];
  updated_at: Timestamp;
}
