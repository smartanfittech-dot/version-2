import { Timestamp } from 'firebase/firestore';
import { Annotation } from './annotations';

/**
 * Enhanced Messaging Types
 *
 * Type definitions for rich messaging with media attachments,
 * quick replies, and patient feedback integration.
 */

// ============================================================================
// Attachment Types
// ============================================================================

export type AttachmentType =
  | 'video'
  | 'image'
  | 'annotated_clip'
  | 'exercise'
  | 'file'
  | 'audio';

export interface BaseAttachment {
  id: string;
  type: AttachmentType;
  url: string;
  thumbnail_url?: string;
  file_name?: string;
  file_size?: number; // bytes
  uploaded_at: Timestamp;
}

export interface VideoAttachment extends BaseAttachment {
  type: 'video';
  metadata: {
    duration_ms: number;
    width: number;
    height: number;
    codec?: string;
  };
}

export interface ImageAttachment extends BaseAttachment {
  type: 'image';
  metadata: {
    width: number;
    height: number;
    format: string; // 'jpg', 'png', 'webp'
  };
}

export interface AnnotatedClipAttachment extends BaseAttachment {
  type: 'annotated_clip';
  metadata: {
    session_id: string;
    exercise_id: string;
    exercise_name: string;
    duration_ms: number;
    annotations: Annotation[];
    metrics?: {
      max_heel_height?: number;
      longest_hold?: number;
      angle_at_peak?: number;
      form_score?: number;
    };
  };
}

export interface ExerciseAttachment extends BaseAttachment {
  type: 'exercise';
  metadata: {
    exercise_id: string;
    exercise_name: string;
    sets: number;
    reps: number;
    hold_time?: number;
    notes?: string;
  };
}

export interface FileAttachment extends BaseAttachment {
  type: 'file';
  metadata: {
    mime_type: string;
  };
}

export interface AudioAttachment extends BaseAttachment {
  type: 'audio';
  metadata: {
    duration_ms: number;
    format: string; // 'mp3', 'ogg', 'wav'
  };
}

export type Attachment =
  | VideoAttachment
  | ImageAttachment
  | AnnotatedClipAttachment
  | ExerciseAttachment
  | FileAttachment
  | AudioAttachment;

// ============================================================================
// Quick Reply Types
// ============================================================================

export interface QuickReply {
  id: string;
  text: string; // Button label
  action?: QuickReplyAction; // Optional action to trigger
  icon?: string; // Optional icon name
}

export type QuickReplyActionType =
  | 'book_visit'
  | 'share_exercise'
  | 'request_feedback'
  | 'send_encouragement'
  | 'custom';

export interface QuickReplyAction {
  type: QuickReplyActionType;
  data?: Record<string, unknown>; // Action-specific data
}

// Predefined quick reply templates
export const DEFAULT_QUICK_REPLIES: QuickReply[] = [
  {
    id: 'great_work',
    text: 'Great work this week',
    action: { type: 'send_encouragement' },
  },
  {
    id: 'slow_down',
    text: 'Slow the movement down',
  },
  {
    id: 'book_visit',
    text: 'Book a visit',
    action: { type: 'book_visit' },
    icon: 'Calendar',
  },
  {
    id: 'share_exercise',
    text: 'Share exercise clip',
    action: { type: 'share_exercise' },
    icon: 'Share',
  },
];

// ============================================================================
// Message Types
// ============================================================================

export interface EnhancedMessage {
  id: string;
  channel_id: string;
  workspace_id: string;

  // Sender info
  sender_uid: string;
  sender_name: string;
  sender_role: 'physio' | 'doctor' | 'patient';

  // Content
  text: string;
  attachments: Attachment[];

  // Quick replies (only shown on latest message)
  quick_replies?: QuickReply[];

  // Thread info
  thread_id?: string; // If this is a reply in a thread
  reply_count: number;
  latest_reply_at?: Timestamp;

  // Reactions (emoji reactions)
  reactions: {
    emoji: string;
    user_ids: string[];
  }[];

  // Message status
  is_edited: boolean;
  edited_at?: Timestamp;
  is_deleted: boolean;
  deleted_at?: Timestamp;

  // Read receipts
  read_by: {
    user_id: string;
    read_at: Timestamp;
  }[];

  // Metadata
  created_at: Timestamp;
  updated_at: Timestamp;
}

// ============================================================================
// Patient Feedback Types
// ============================================================================

export interface FeedbackItem {
  session_id: string;
  exercise_id?: string; // Optional, if feedback is exercise-specific
  exercise_name?: string;

  // Patient-reported metrics
  pain_level?: number; // 0-10 scale
  difficulty_level?: number; // 1-5 scale (1=very easy, 5=very hard)
  notes?: string;

  // Pain location (if applicable)
  pain_location?: {
    body_part: string; // e.g., "knee", "hip", "back"
    side?: 'left' | 'right' | 'both';
  };

  // Mood/feelings
  mood?: 'great' | 'good' | 'okay' | 'tired' | 'frustrated';

  submitted_at: Timestamp;
}

export interface PatientFeedback {
  patient_id: string;
  workspace_id: string;

  // All feedback items
  feedback_items: FeedbackItem[];

  // Linked discussion channel
  discussion_channel_id: string;

  // Summary stats
  avg_pain_level?: number;
  avg_difficulty_level?: number;
  total_feedback_count: number;

  // Metadata
  created_at: Timestamp;
  updated_at: Timestamp;
}

// ============================================================================
// Channel Types
// ============================================================================

export interface Channel {
  id: string;
  workspace_id: string;
  type: 'patient' | 'team' | 'direct'; // patient = patient-physio, team = clinic team

  // Channel info
  name: string;
  description?: string;
  avatar_url?: string;

  // Members
  member_uids: string[];
  patient_id?: string; // If type is 'patient'

  // Channel settings
  is_archived: boolean;
  is_muted_by: string[]; // User IDs who muted this channel

  // Message counts
  message_count: number;
  unread_count_by_user: Record<string, number>; // { userId: unreadCount }

  // Latest message preview
  latest_message?: {
    text: string;
    sender_name: string;
    sent_at: Timestamp;
    has_attachments: boolean;
  };

  // Metadata
  created_at: Timestamp;
  created_by: string;
  updated_at: Timestamp;
}

// ============================================================================
// UI/Presentation Models
// ============================================================================

export interface MessageComposerState {
  text: string;
  attachments: Attachment[];
  quick_replies: QuickReply[];
  is_uploading: boolean;
  upload_progress: number; // 0-100
  active_thread_id?: string; // If replying to a thread
}

export interface AttachmentPreview {
  id: string;
  type: AttachmentType;
  preview_url: string; // Thumbnail or preview
  file_name: string;
  file_size: number;
  upload_status: 'pending' | 'uploading' | 'completed' | 'failed';
  upload_progress: number; // 0-100
  error?: string;
}

export interface MessageThread {
  parent_message: EnhancedMessage;
  replies: EnhancedMessage[];
  reply_count: number;
  participant_uids: string[];
}

// ============================================================================
// Actions & Inputs
// ============================================================================

export interface SendMessageInput {
  channel_id: string;
  text: string;
  attachments?: Attachment[];
  quick_replies?: QuickReply[];
  thread_id?: string; // If replying to a thread
}

export interface SendQuickReplyInput {
  channel_id: string;
  quick_reply: QuickReply;
  parent_message_id?: string;
}

export interface SendAnnotatedClipInput {
  channel_id: string;
  session_id: string;
  exercise_id: string;
  message: string;
  annotations: Annotation[];
}

export interface LinkFeedbackInput {
  patient_id: string;
  session_id: string;
  channel_id: string;
  feedback: FeedbackItem;
}

export interface UploadAttachmentInput {
  file: File;
  type: AttachmentType;
  channel_id: string;
}

// ============================================================================
// Firestore Document Types
// ============================================================================

export interface EnhancedMessageDocument {
  // Firestore path: channels/{channelId}/messages/{messageId}
  id: string;
  channel_id: string;
  workspace_id: string;
  sender_uid: string;
  sender_name: string;
  sender_role: 'physio' | 'doctor' | 'patient';
  text: string;
  attachments: Attachment[];
  quick_replies?: QuickReply[];
  thread_id?: string;
  reply_count: number;
  latest_reply_at?: Timestamp;
  reactions: {
    emoji: string;
    user_ids: string[];
  }[];
  is_edited: boolean;
  edited_at?: Timestamp;
  is_deleted: boolean;
  deleted_at?: Timestamp;
  read_by: {
    user_id: string;
    read_at: Timestamp;
  }[];
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface PatientFeedbackDocument {
  // Firestore path: patient_feedback/{patientId}
  patient_id: string;
  workspace_id: string;
  feedback_items: FeedbackItem[];
  discussion_channel_id: string;
  avg_pain_level?: number;
  avg_difficulty_level?: number;
  total_feedback_count: number;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface ChannelDocument {
  // Firestore path: channels/{channelId}
  id: string;
  workspace_id: string;
  type: 'patient' | 'team' | 'direct';
  name: string;
  description?: string;
  avatar_url?: string;
  member_uids: string[];
  patient_id?: string;
  is_archived: boolean;
  is_muted_by: string[];
  message_count: number;
  unread_count_by_user: Record<string, number>;
  latest_message?: Channel['latest_message'];
  created_at: Timestamp;
  created_by: string;
  updated_at: Timestamp;
}

// ============================================================================
// Real-time Listener Types
// ============================================================================

export interface MessageListener {
  channel_id: string;
  last_message_id?: string;
  callback: (messages: EnhancedMessage[]) => void;
  error_callback?: (error: Error) => void;
}

export interface ChannelListener {
  workspace_id: string;
  user_id: string;
  callback: (channels: Channel[]) => void;
  error_callback?: (error: Error) => void;
}

// ============================================================================
// Notification Types
// ============================================================================

export interface MessageNotification {
  type: 'new_message' | 'new_reply' | 'mention';
  message_id: string;
  channel_id: string;
  sender_name: string;
  message_preview: string;
  has_attachments: boolean;
  timestamp: Timestamp;
}
