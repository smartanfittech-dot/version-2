import type { Timestamp } from 'firebase-admin/firestore';

/**
 * Video Annotation Types
 *
 * Type definitions for session video annotation system.
 * Supports drawing tools, pose overlays, and direct patient messaging.
 */

// ============================================================================
// Core Annotation Models
// ============================================================================

export type AnnotationType = 'pen' | 'text' | 'arrow' | 'circle' | 'rectangle' | 'eraser' | 'highlight';

export type AnnotationColor =
  | '#FF6B6B' // Red
  | '#4ECDC4' // Teal
  | '#FFE66D' // Yellow
  | '#95E1D3' // Mint
  | '#F38181' // Pink
  | '#AA96DA' // Purple
  | '#FCBAD3' // Light pink
  | '#A8DADC' // Light blue
  | '#111827' // Black
  | '#22A559'; // Green

export interface Point {
  x: number; // Normalized 0-1 relative to video dimensions
  y: number; // Normalized 0-1 relative to video dimensions
}

export type ArrowStyle = 'straight' | 'curved' | 'elbow';
export type ArrowHeadType = 'none' | 'end' | 'start' | 'both';

export interface Annotation {
  id: string; // Unique annotation ID
  type: AnnotationType;
  timestamp_ms: number; // Millisecond timestamp in video
  frame: number; // Frame number in animation clip
  color: AnnotationColor;
  created_by: string; // Physio UID
  created_at: Timestamp;

  // Drawing data (for pen strokes)
  paths?: Point[][]; // Array of paths, each path is array of points

  // Text data
  text?: string;
  position?: Point; // Position for text/arrows

  // Arrow data
  start?: Point;
  end?: Point;
  arrowStyle?: ArrowStyle; // straight, curved, or elbow
  arrowHeadType?: ArrowHeadType; // none, end, start, both
  controlPoint?: Point; // For curved arrows (bezier control point)

  // Circle/highlight data
  center?: Point;
  radius?: number; // Normalized 0-1

  // Rectangle data
  width?: number; // Normalized 0-1
  height?: number; // Normalized 0-1

  // Stroke style
  lineWidth?: number; // 1-10, default 3

  // Text style
  fontSize?: number; // px on the annotation canvas, default 22
}

/**
 * An annotation still being drawn on screen. `created_by` and `created_at`
 * are stamped by the server when it is saved (src/lib/sessions/annotations.ts),
 * so a draft does not have them yet.
 */
export type AnnotationDraft = Omit<Annotation, 'created_by' | 'created_at'>;

export interface PoseOverlayConfig {
  show_skeleton: boolean; // Display full skeleton
  show_angles: boolean; // Display joint angles
  highlighted_joints: string[]; // e.g., ["knee_left", "hip_left"]
  angle_precision: number; // Decimal places for angle display (default: 0, whole degrees)
}

export interface MetricsSnapshot {
  // Extracted from ClipFacts
  max_heel_height?: number; // cm
  longest_hold?: number; // seconds
  angle_at_peak?: number; // degrees
  peak_frame?: number; // Frame number where peak occurs

  // Additional metrics
  rep_count?: number;
  avg_form_score?: number;
  range_of_motion?: number; // degrees
}

export interface QuickMessage {
  template: string; // Message template text
  category: 'positive' | 'correction' | 'instruction';
  sent_at: Timestamp;
}

export interface SessionAnnotation {
  // Document ID: {sessionId}_{exerciseId}
  session_id: string;
  exercise_id: string;
  exercise_name: string;
  patient_id: string;
  physio_id: string;
  workspace_id: string;

  // Video/clip reference
  clip_ref: {
    storage_path: string;
    duration_ms: number;
    fps: number;
    total_frames: number;
  };

  // Annotations
  annotations: Annotation[];

  // Pose overlay configuration
  overlay_config: PoseOverlayConfig;

  // Metrics displayed
  metrics_snapshot: MetricsSnapshot;

  // Quick messages sent
  quick_messages: QuickMessage[];

  // Custom message
  custom_message?: string;

  // Actions taken
  saved_to_notes: boolean;
  sent_to_patient: boolean;
  sent_at?: Timestamp;

  // Metadata
  created_at: Timestamp;
  updated_at: Timestamp;
}

// ============================================================================
// Message Templates
// ============================================================================

export type MessageCategory = 'positive' | 'correction' | 'instruction';

export interface MessageTemplate {
  id: string;
  category: MessageCategory;
  text: string;
  emoji?: string;
  usage_count: number;
  last_used_at?: Timestamp;
  workspace_id: string;
  created_by?: string; // Physio who created custom template
  is_default: boolean; // True for system templates
}

// Default templates that will be seeded
export const DEFAULT_MESSAGE_TEMPLATES: Omit<MessageTemplate, 'id' | 'workspace_id' | 'usage_count' | 'last_used_at' | 'is_default'>[] = [
  { category: 'positive', text: 'Great work this week', emoji: '🎉' },
  { category: 'positive', text: 'Excellent form!', emoji: '👏' },
  { category: 'positive', text: 'Keep up the great progress', emoji: '💪' },
  { category: 'correction', text: 'Slow the movement down', emoji: '🐢' },
  { category: 'correction', text: 'Increase your range of motion', emoji: '📏' },
  { category: 'correction', text: 'Focus on keeping your knee aligned', emoji: '🎯' },
  { category: 'instruction', text: 'Try to hold for 2 seconds at the top', emoji: '⏱️' },
  { category: 'instruction', text: 'Push through your heel', emoji: '👟' },
  { category: 'instruction', text: 'Keep your core engaged', emoji: '💡' },
];

// ============================================================================
// UI/Presentation Models
// ============================================================================

export interface AnnotationToolConfig {
  type: AnnotationType;
  label: string;
  icon: string; // Icon name
  cursor: string; // CSS cursor
  color: AnnotationColor;
}

export const ANNOTATION_TOOLS: AnnotationToolConfig[] = [
  { type: 'pen', label: 'Draw', icon: 'Pencil', cursor: 'crosshair', color: '#FF6B6B' },
  { type: 'text', label: 'Text', icon: 'Type', cursor: 'text', color: '#4ECDC4' },
  { type: 'arrow', label: 'Arrow', icon: 'ArrowRight', cursor: 'crosshair', color: '#FFE66D' },
  { type: 'circle', label: 'Circle', icon: 'Circle', cursor: 'crosshair', color: '#95E1D3' },
];

export interface VideoPlayerState {
  isPlaying: boolean;
  currentTime: number; // milliseconds
  currentFrame: number;
  duration: number; // milliseconds
  totalFrames: number;
  playbackRate: number; // 0.25, 0.5, 1, 1.5, 2
  volume: number; // 0-1
}

export interface CanvasState {
  activeAnnotations: Annotation[]; // Annotations visible at current timestamp
  selectedAnnotationId: string | null;
  activeTool: AnnotationType | 'cursor'; // 'cursor' for select/pan
  activeColor: AnnotationColor;
  isDrawing: boolean;
  currentPath: Point[]; // Current path being drawn
}

// ============================================================================
// Annotation Actions
// ============================================================================

export interface CreateAnnotationInput {
  type: AnnotationType;
  timestamp_ms: number;
  frame: number;
  color: AnnotationColor;
  paths?: Point[][];
  text?: string;
  position?: Point;
  start?: Point;
  end?: Point;
  center?: Point;
  radius?: number;
}

export interface SendAnnotatedClipInput {
  patient_id: string;
  session_id: string;
  exercise_id: string;
  annotations: Annotation[];
  message: string;
  include_metrics: boolean;
  clip_start_ms?: number; // Optional trim start
  clip_end_ms?: number; // Optional trim end
}

export interface SaveAnnotationsToNotesInput {
  patient_id: string;
  session_id: string;
  exercise_id: string;
  notes: string;
  include_snapshot: boolean; // Include frame snapshot image
}

// ============================================================================
// Storage Paths
// ============================================================================

export interface AnnotationStoragePaths {
  // Original clip
  original_clip: string; // sessions/{patientId}/{sessionId}/clips/{exerciseId}.mp4

  // Annotated clip (rendered with annotations)
  annotated_clip: string; // sessions/{patientId}/{sessionId}/annotated/{exerciseId}_{timestamp}.mp4

  // Annotation data (JSON sidecar)
  annotation_data: string; // sessions/{patientId}/{sessionId}/annotated/{exerciseId}_{timestamp}.json

  // Thumbnail/snapshot
  thumbnail: string; // sessions/{patientId}/{sessionId}/annotated/{exerciseId}_{timestamp}_thumb.jpg
}

// ============================================================================
// Firestore Document Types
// ============================================================================

export interface SessionAnnotationDocument {
  // Firestore path: session_annotations/{sessionId}_{exerciseId}
  session_id: string;
  exercise_id: string;
  exercise_name: string;
  patient_id: string;
  physio_id: string;
  workspace_id: string;
  clip_ref: SessionAnnotation['clip_ref'];
  annotations: Annotation[];
  overlay_config: PoseOverlayConfig;
  metrics_snapshot: MetricsSnapshot;
  quick_messages: QuickMessage[];
  custom_message?: string;
  saved_to_notes: boolean;
  sent_to_patient: boolean;
  sent_at?: Timestamp;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface MessageTemplateDocument {
  // Firestore path: workspaces/{workspaceId}/message_templates/{templateId}
  id: string;
  category: MessageCategory;
  text: string;
  emoji?: string;
  usage_count: number;
  last_used_at?: Timestamp;
  workspace_id: string;
  created_by?: string;
  is_default: boolean;
  created_at: Timestamp;
  updated_at: Timestamp;
}

// ============================================================================
// Video Processing Types
// ============================================================================

export interface AnnotationRenderConfig {
  video_width: number;
  video_height: number;
  fps: number;
  output_format: 'mp4' | 'webm';
  quality: 'low' | 'medium' | 'high';
  include_pose_overlay: boolean;
  include_metrics_overlay: boolean;
}

export interface AnnotationRenderJob {
  job_id: string;
  session_id: string;
  exercise_id: string;
  config: AnnotationRenderConfig;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  progress: number; // 0-100
  output_url?: string;
  error?: string;
  created_at: Timestamp;
  completed_at?: Timestamp;
}
