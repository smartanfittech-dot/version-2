/**
 * Session Annotations Utilities
 *
 * Server-side logic for managing video annotations, message templates,
 * and annotated clip generation.
 */

import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import {
  DEFAULT_MESSAGE_TEMPLATES,
} from '@/types/annotations';
import type {
  SessionAnnotation,
  Annotation,
  CreateAnnotationInput,
  MessageTemplate,
  AnnotationStoragePaths,
  MetricsSnapshot,
} from '@/types/annotations';

// Collection names
const SESSION_ANNOTATIONS = 'session_annotations';
const MESSAGE_TEMPLATES = 'message_templates';

// ============================================================================
// Annotation CRUD Operations
// ============================================================================

/**
 * Create a new annotation on a session clip
 */
export async function createAnnotation(
  sessionId: string,
  exerciseId: string,
  physioId: string,
  annotationInput: CreateAnnotationInput
): Promise<Annotation> {
  const annotation: Annotation = {
    id: generateAnnotationId(),
    ...annotationInput,
    created_by: physioId,
    created_at: Timestamp.now(),
  };

  return annotation;
}

/**
 * Get all annotations for a session/exercise
 */
export async function getSessionAnnotations(
  sessionId: string,
  exerciseId: string
): Promise<SessionAnnotation | null> {
  const docId = `${sessionId}_${exerciseId}`;
  const annotationDoc = await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).get();

  if (!annotationDoc.exists) {
    return null;
  }

  return annotationDoc.data() as SessionAnnotation;
}

/**
 * Save annotations to a session
 */
export async function saveSessionAnnotations(
  sessionAnnotation: SessionAnnotation
): Promise<void> {
  const docId = `${sessionAnnotation.session_id}_${sessionAnnotation.exercise_id}`;

  await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).set({
    ...sessionAnnotation,
    updated_at: Timestamp.now(),
  });
}

/**
 * Update specific annotations in a session
 */
export async function updateAnnotations(
  sessionId: string,
  exerciseId: string,
  annotations: Annotation[]
): Promise<void> {
  const docId = `${sessionId}_${exerciseId}`;

  await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).update({
    annotations,
    updated_at: Timestamp.now(),
  });
}

/**
 * Delete an annotation
 */
export async function deleteAnnotation(
  sessionId: string,
  exerciseId: string,
  annotationId: string
): Promise<void> {
  const docId = `${sessionId}_${exerciseId}`;
  const annotationDoc = await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).get();

  if (!annotationDoc.exists) {
    throw new Error('Session annotations not found');
  }

  const data = annotationDoc.data() as SessionAnnotation;
  const updatedAnnotations = data.annotations.filter((a) => a.id !== annotationId);

  await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).update({
    annotations: updatedAnnotations,
    updated_at: Timestamp.now(),
  });
}

// ============================================================================
// Message Templates
// ============================================================================

/**
 * Get message templates for a workspace
 */
export async function getMessageTemplates(workspaceId: string): Promise<MessageTemplate[]> {
  const templatesSnapshot = await adminDb
    .collection(MESSAGE_TEMPLATES)
    .where('workspace_id', '==', workspaceId)
    .orderBy('usage_count', 'desc')
    .get();

  return templatesSnapshot.docs.map((doc) => doc.data() as MessageTemplate);
}

/**
 * Seed default message templates for a workspace
 */
export async function seedMessageTemplates(workspaceId: string): Promise<void> {
  const batch = adminDb.batch();

  for (const template of DEFAULT_MESSAGE_TEMPLATES) {
    const docRef = adminDb.collection(MESSAGE_TEMPLATES).doc();
    batch.set(docRef, {
      id: docRef.id,
      ...template,
      workspace_id: workspaceId,
      usage_count: 0,
      is_default: true,
      created_at: Timestamp.now(),
      updated_at: Timestamp.now(),
    });
  }

  await batch.commit();
}

/**
 * Increment usage count for a template
 */
export async function trackTemplateUsage(templateId: string): Promise<void> {
  const templateRef = adminDb.collection(MESSAGE_TEMPLATES).doc(templateId);

  await adminDb.runTransaction(async (transaction) => {
    const templateDoc = await transaction.get(templateRef);

    if (!templateDoc.exists) {
      throw new Error('Template not found');
    }

    const currentCount = (templateDoc.data() as MessageTemplate).usage_count || 0;

    transaction.update(templateRef, {
      usage_count: currentCount + 1,
      last_used_at: Timestamp.now(),
      updated_at: Timestamp.now(),
    });
  });
}

/**
 * Create custom message template
 */
export async function createCustomTemplate(
  workspaceId: string,
  physioId: string,
  text: string,
  category: MessageTemplate['category']
): Promise<MessageTemplate> {
  const docRef = adminDb.collection(MESSAGE_TEMPLATES).doc();

  const template: MessageTemplate = {
    id: docRef.id,
    workspace_id: workspaceId,
    category,
    text,
    usage_count: 0,
    is_default: false,
    created_by: physioId,
  };

  await docRef.set({
    ...template,
    created_at: Timestamp.now(),
    updated_at: Timestamp.now(),
  });

  return template;
}

// ============================================================================
// Annotation Actions
// ============================================================================

/**
 * Mark annotations as saved to notes
 */
export async function markAsSavedToNotes(
  sessionId: string,
  exerciseId: string
): Promise<void> {
  const docId = `${sessionId}_${exerciseId}`;

  await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).update({
    saved_to_notes: true,
    updated_at: Timestamp.now(),
  });
}

/**
 * Mark annotations as sent to patient
 */
export async function markAsSentToPatient(
  sessionId: string,
  exerciseId: string
): Promise<void> {
  const docId = `${sessionId}_${exerciseId}`;

  await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).update({
    sent_to_patient: true,
    sent_at: Timestamp.now(),
    updated_at: Timestamp.now(),
  });
}

/**
 * Add quick message to session annotations
 */
export async function addQuickMessage(
  sessionId: string,
  exerciseId: string,
  templateText: string,
  category: MessageTemplate['category']
): Promise<void> {
  const docId = `${sessionId}_${exerciseId}`;
  const annotationDoc = await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).get();

  if (!annotationDoc.exists) {
    throw new Error('Session annotations not found');
  }

  const data = annotationDoc.data() as SessionAnnotation;
  const quickMessage = {
    template: templateText,
    category,
    sent_at: Timestamp.now(),
  };

  await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).update({
    quick_messages: [...data.quick_messages, quickMessage],
    updated_at: Timestamp.now(),
  });
}

/**
 * Update custom message
 */
export async function updateCustomMessage(
  sessionId: string,
  exerciseId: string,
  message: string
): Promise<void> {
  const docId = `${sessionId}_${exerciseId}`;

  await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).update({
    custom_message: message,
    updated_at: Timestamp.now(),
  });
}

// ============================================================================
// Metrics Extraction
// ============================================================================

/**
 * Extract metrics snapshot from session clip data
 * This would integrate with existing session analysis code
 */
export async function extractMetricsSnapshot(
  sessionId: string,
  exerciseId: string
): Promise<MetricsSnapshot> {
  // TODO: Integrate with existing ClipFacts and analysis code
  // This would read the session data and extract:
  // - Max heel height from animation data
  // - Longest hold duration from rep boundaries
  // - Peak angle from joint angle tracking
  // - Rep count and form scores

  // Placeholder implementation
  return {
    max_heel_height: 0,
    longest_hold: 0,
    angle_at_peak: 0,
    peak_frame: 0,
    rep_count: 0,
    avg_form_score: 0,
    range_of_motion: 0,
  };
}

// ============================================================================
// Storage Path Helpers
// ============================================================================

/**
 * Generate storage paths for annotation assets
 */
export function getAnnotationStoragePaths(
  patientId: string,
  sessionId: string,
  exerciseId: string
): AnnotationStoragePaths {
  const timestamp = Date.now();
  const basePath = `sessions/${patientId}/${sessionId}`;

  return {
    original_clip: `${basePath}/clips/${exerciseId}.mp4`,
    annotated_clip: `${basePath}/annotated/${exerciseId}_${timestamp}.mp4`,
    annotation_data: `${basePath}/annotated/${exerciseId}_${timestamp}.json`,
    thumbnail: `${basePath}/annotated/${exerciseId}_${timestamp}_thumb.jpg`,
  };
}

// ============================================================================
// Initialization
// ============================================================================

/**
 * Initialize session annotation document
 */
export async function initializeSessionAnnotation(
  sessionId: string,
  exerciseId: string,
  exerciseName: string,
  patientId: string,
  physioId: string,
  workspaceId: string,
  clipRef: SessionAnnotation['clip_ref']
): Promise<SessionAnnotation> {
  const docId = `${sessionId}_${exerciseId}`;

  const metricsSnapshot = await extractMetricsSnapshot(sessionId, exerciseId);

  const sessionAnnotation: SessionAnnotation = {
    session_id: sessionId,
    exercise_id: exerciseId,
    exercise_name: exerciseName,
    patient_id: patientId,
    physio_id: physioId,
    workspace_id: workspaceId,
    clip_ref: clipRef,
    annotations: [],
    overlay_config: {
      show_skeleton: true,
      show_angles: true,
      highlighted_joints: ['knee_left', 'knee_right'],
      angle_precision: 0,
    },
    metrics_snapshot: metricsSnapshot,
    quick_messages: [],
    saved_to_notes: false,
    sent_to_patient: false,
    created_at: Timestamp.now(),
    updated_at: Timestamp.now(),
  };

  await adminDb.collection(SESSION_ANNOTATIONS).doc(docId).set(sessionAnnotation);

  return sessionAnnotation;
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Generate unique annotation ID
 */
function generateAnnotationId(): string {
  return `ann_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Validate annotation data
 */
export function validateAnnotation(annotation: CreateAnnotationInput): boolean {
  // Validate required fields
  if (!annotation.type || typeof annotation.timestamp_ms !== 'number' || !annotation.color) {
    return false;
  }

  // Validate type-specific data
  switch (annotation.type) {
    case 'pen':
      return Array.isArray(annotation.paths) && annotation.paths.length > 0;
    case 'text':
      return typeof annotation.text === 'string' && annotation.text.length > 0 && !!annotation.position;
    case 'arrow':
      return !!annotation.start && !!annotation.end;
    case 'circle':
      return !!annotation.center && typeof annotation.radius === 'number';
    default:
      return false;
  }
}

/**
 * Get annotations at specific timestamp
 */
export function getAnnotationsAtTimestamp(
  annotations: Annotation[],
  timestampMs: number,
  toleranceMs: number = 500
): Annotation[] {
  return annotations.filter(
    (a) => Math.abs(a.timestamp_ms - timestampMs) <= toleranceMs
  );
}

/**
 * Get all unique timestamps with annotations
 */
export function getAnnotationTimestamps(annotations: Annotation[]): number[] {
  const timestamps = annotations.map((a) => a.timestamp_ms);
  return Array.from(new Set(timestamps)).sort((a, b) => a - b);
}
