/**
 * Video Annotation Modal
 *
 * Full-screen modal for annotating session videos.
 * Integrates video player, annotation tools, pose overlay, metrics, and messaging.
 */

'use client';

import React, { useState, useCallback, useRef } from 'react';
import type {
  Annotation,
  CreateAnnotationInput,
  AnnotationType,
  AnnotationColor,
  Point,
  VideoPlayerState,
  MetricsSnapshot,
  PoseOverlayConfig,
  MessageTemplate,
} from '@/types/annotations';
import {
  VideoPlayerWithAnnotations,
  type VideoPlayerWithAnnotationsHandle,
} from './VideoPlayerWithAnnotations';
import { AnnotationToolbar } from './AnnotationToolbar';
import { MessagePanel } from './MessagePanel';
import { MetricsDisplay, MetricsSummaryCard } from './MetricsDisplay';
import { PoseOverlay } from './PoseOverlay';
import { AlertCircle, X } from '@/components/icons';

interface VideoAnnotationModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string;
  exerciseId: string;
  exerciseName: string;
  videoUrl: string;
  initialAnnotations?: Annotation[];
  metrics: MetricsSnapshot;
  messageTemplates: MessageTemplate[];
  onSave: (
    annotations: Annotation[],
    message?: string,
    saveToNotes?: boolean,
    imageDataUrl?: string
  ) => Promise<void>;
}

export function VideoAnnotationModal({
  isOpen,
  onClose,
  sessionId,
  exerciseId,
  exerciseName,
  videoUrl,
  initialAnnotations = [],
  metrics,
  messageTemplates,
  onSave,
}: VideoAnnotationModalProps) {
  // Annotation state
  const [annotations, setAnnotations] = useState<Annotation[]>(initialAnnotations);
  const [activeTool, setActiveTool] = useState<'cursor' | AnnotationType>('cursor');
  const [activeColor, setActiveColor] = useState<AnnotationColor>('#FF6B6B');
  const [lineWidth, setLineWidth] = useState(3);
  const [undoStack, setUndoStack] = useState<Annotation[][]>([]);
  const [redoStack, setRedoStack] = useState<Annotation[][]>([]);

  // Video player state
  const [playerState, setPlayerState] = useState<VideoPlayerState>({
    isPlaying: false,
    currentTime: 0,
    currentFrame: 0,
    duration: 0,
    totalFrames: 0,
    playbackRate: 1,
    volume: 0.5,
  });

  // Pose overlay state
  const [poseConfig, setPoseConfig] = useState<PoseOverlayConfig>({
    show_skeleton: true,
    show_angles: true,
    highlighted_joints: ['knee_left', 'knee_right'],
    angle_precision: 0,
  });

  // Message state
  const [saveToNotes, setSaveToNotes] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  // Drawing state
  const [currentPath, setCurrentPath] = useState<Point[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);

  const playerRef = useRef<VideoPlayerWithAnnotationsHandle>(null);

  if (!isOpen) return null;

  // Handle tool change
  const handleToolChange = (tool: 'cursor' | AnnotationType) => {
    setActiveTool(tool);
    setCurrentPath([]);
    setIsDrawing(false);
  };

  // Handle color change
  const handleColorChange = (color: AnnotationColor) => {
    setActiveColor(color);
  };

  // Handle canvas mouse down
  const handleCanvasMouseDown = useCallback(
    (point: Point) => {
      if (activeTool === 'cursor') return;

      setIsDrawing(true);

      if (activeTool === 'pen') {
        setCurrentPath([point]);
      }
    },
    [activeTool]
  );

  // Handle canvas mouse move
  const handleCanvasMouseMove = useCallback(
    (point: Point) => {
      if (!isDrawing || activeTool !== 'pen') return;

      setCurrentPath((prev) => [...prev, point]);
    },
    [isDrawing, activeTool]
  );

  // Handle canvas mouse up
  const handleCanvasMouseUp = useCallback(
    (point: Point) => {
      if (!isDrawing) return;

      setIsDrawing(false);

      // Create annotation based on tool
      const newAnnotation: CreateAnnotationInput = {
        type: activeTool as AnnotationType,
        timestamp_ms: playerState.currentTime,
        frame: playerState.currentFrame,
        color: activeColor,
      };

      switch (activeTool) {
        case 'pen':
          if (currentPath.length > 1) {
            newAnnotation.paths = [currentPath];
          }
          break;

        case 'text':
          const text = prompt('Enter text:');
          if (text) {
            newAnnotation.text = text;
            newAnnotation.position = point;
          } else {
            setCurrentPath([]);
            return;
          }
          break;

        case 'circle':
          if (currentPath.length > 0) {
            const start = currentPath[0];
            const radius = Math.sqrt(
              Math.pow(point.x - start.x, 2) + Math.pow(point.y - start.y, 2)
            );
            newAnnotation.center = start;
            newAnnotation.radius = radius;
          }
          break;

        case 'arrow':
          if (currentPath.length > 0) {
            newAnnotation.start = currentPath[0];
            newAnnotation.end = point;
          }
          break;
      }

      // Add annotation
      const annotation: Annotation = {
        id: `ann_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        ...newAnnotation,
        created_by: 'current-user', // Replace with actual user ID
        created_at: { toDate: () => new Date() } as any,
      };

      addAnnotation(annotation);
      setCurrentPath([]);
    },
    [isDrawing, activeTool, activeColor, currentPath, playerState]
  );

  // Add annotation with undo support
  const addAnnotation = (annotation: Annotation) => {
    setUndoStack((prev) => [...prev, annotations]);
    setRedoStack([]);
    setAnnotations((prev) => [...prev, annotation]);
  };

  // Undo
  const handleUndo = () => {
    if (undoStack.length === 0) return;

    const previousState = undoStack[undoStack.length - 1];
    setRedoStack((prev) => [...prev, annotations]);
    setAnnotations(previousState);
    setUndoStack((prev) => prev.slice(0, -1));
  };

  // Redo
  const handleRedo = () => {
    if (redoStack.length === 0) return;

    const nextState = redoStack[redoStack.length - 1];
    setUndoStack((prev) => [...prev, annotations]);
    setAnnotations(nextState);
    setRedoStack((prev) => prev.slice(0, -1));
  };

  // Clear all annotations
  const handleClear = () => {
    if (confirm('Clear all annotations?')) {
      setUndoStack((prev) => [...prev, annotations]);
      setRedoStack([]);
      setAnnotations([]);
    }
  };

  // Toggle pose overlay
  const handleTogglePoseOverlay = () => {
    setPoseConfig((prev) => ({ ...prev, show_skeleton: !prev.show_skeleton }));
  };

  // Send message
  const handleSendMessage = async (message: string, templateId?: string) => {
    setIsSaving(true);
    setError('');
    try {
      const imageDataUrl = playerRef.current?.captureFrame() ?? undefined;
      if (!imageDataUrl) {
        setError('Could not capture the annotated frame. Please try again.');
        return;
      }
      await onSave(annotations, message, saveToNotes, imageDataUrl);
    } catch (err) {
      console.error('Error saving annotations:', err);
      setError('Could not save the annotations. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="relative flex h-full w-full max-w-[1800px] flex-col bg-sr-page p-6">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-sr-ink">Annotate Session</h2>
            <p className="mt-1 text-sm text-sr-muted">
              {exerciseName} · Session {sessionId.slice(0, 8)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink"
            aria-label="Close"
          >
            <X size={24} />
          </button>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Main content */}
        <div className="flex flex-1 gap-4 overflow-hidden">
          {/* Left sidebar - Tools */}
          <div className="w-64 flex-shrink-0 space-y-4 overflow-y-auto">
            <AnnotationToolbar
              activeTool={activeTool}
              activeColor={activeColor}
              onToolChange={handleToolChange}
              onColorChange={handleColorChange}
              lineWidth={lineWidth}
              onLineWidthChange={setLineWidth}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onClear={handleClear}
              showPoseOverlay={poseConfig.show_skeleton}
              onTogglePoseOverlay={handleTogglePoseOverlay}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
            />

            <MetricsSummaryCard metrics={metrics} />
          </div>

          {/* Center - Video player */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <VideoPlayerWithAnnotations
              ref={playerRef}
              videoUrl={videoUrl}
              annotations={annotations}
              playerState={playerState}
              onPlayerStateChange={(state) =>
                setPlayerState((prev) => ({ ...prev, ...state }))
              }
              onCanvasMouseDown={handleCanvasMouseDown}
              onCanvasMouseMove={handleCanvasMouseMove}
              onCanvasMouseUp={handleCanvasMouseUp}
              showPoseOverlay={poseConfig.show_skeleton}
              poseConfig={poseConfig}
              activeTool={
                activeTool === 'highlight'
                  ? 'pen'
                  : // This player cannot draw rectangles or erase.
                    activeTool === 'rectangle' || activeTool === 'eraser'
                    ? 'cursor'
                    : activeTool
              }
            />
          </div>

          {/* Right sidebar - Messaging */}
          <div className="w-96 flex-shrink-0 overflow-y-auto">
            <MessagePanel
              templates={messageTemplates}
              onSendMessage={handleSendMessage}
              onSaveToNotes={setSaveToNotes}
              saveToNotes={saveToNotes}
              isSending={isSaving}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
