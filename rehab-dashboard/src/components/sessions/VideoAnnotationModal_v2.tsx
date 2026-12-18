/**
 * Video Annotation Modal (Capture-based approach)
 *
 * Full-screen modal for annotating session videos.
 * Uses the same capture-and-overlay approach as MotionReplayModal for reliability.
 */

'use client';

import React, { useState, useCallback, useRef, useEffect } from 'react';
import ReactPlayer from 'react-player';
import type {
  Annotation,
  AnnotationType,
  AnnotationColor,
  Point,
  MetricsSnapshot,
  MessageTemplate,
  ArrowStyle,
  ArrowHeadType,
} from '@/types/annotations';
import { AnnotationToolbar } from './AnnotationToolbar';
import { MessagePanel } from './MessagePanel';
import { MetricsSummaryCard } from './MetricsDisplay';
import { X, Pencil } from '@/components/icons';
import { Timestamp } from 'firebase/firestore';

interface VideoAnnotationModalV2Props {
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

export function VideoAnnotationModalV2({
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
}: VideoAnnotationModalV2Props) {
  const playerRef = useRef<ReactPlayer>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement>(null); // Hidden canvas for video capture

  // Annotation mode state
  const [annotationMode, setAnnotationMode] = useState(false);
  const [capturedFrame, setCapturedFrame] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>(initialAnnotations);
  const [activeTool, setActiveTool] = useState<'cursor' | AnnotationType>('cursor');
  const [activeColor, setActiveColor] = useState<AnnotationColor>('#FF6B6B');
  const [lineWidth, setLineWidth] = useState(3);
  const [currentPath, setCurrentPath] = useState<Point[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [saveToNotes, setSaveToNotes] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Video player state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  if (!isOpen) return null;

  const handleToggleAnnotationMode = useCallback(() => {
    if (!annotationMode) {
      // Entering annotation mode - capture the current video frame
      setIsPlaying(false); // Pause the video

      // Wait for video to pause, then capture
      setTimeout(() => {
        const video = playerRef.current?.getInternalPlayer() as HTMLVideoElement;
        if (!video || !captureCanvasRef.current) {
          alert('Unable to capture video frame. Please try again.');
          return;
        }

        try {
          const canvas = captureCanvasRef.current;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            alert('Unable to create canvas context');
            return;
          }

          // Draw the current video frame
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

          // Convert to data URL
          const dataUrl = canvas.toDataURL('image/png');
          setCapturedFrame(dataUrl);
          setAnnotationMode(true);
        } catch (error) {
          console.error('Failed to capture frame:', error);
          alert('Could not capture the video frame. Please try again.');
        }
      }, 100);
    } else {
      // Exiting annotation mode
      setAnnotationMode(false);
      setActiveTool('cursor');
      setAnnotations([]);
      setCapturedFrame(null);
    }
  }, [annotationMode]);

  const handleSendAnnotation = useCallback(
    async (message: string) => {
      if (!message.trim()) {
        alert('Please add a message before sending');
        return;
      }

      if (!capturedFrame || !canvasRef.current) {
        alert('No annotated frame to send');
        return;
      }

      try {
        setIsSaving(true);

        // Create a composite canvas with the captured frame and annotations
        const compositeCanvas = document.createElement('canvas');
        const ctx = compositeCanvas.getContext('2d');
        if (!ctx) {
          throw new Error('Could not create canvas context');
        }

        // Load the captured frame as an image
        const img = new Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = capturedFrame;
        });

        // Set canvas size to match the image
        compositeCanvas.width = img.width;
        compositeCanvas.height = img.height;

        // Draw the captured frame
        ctx.drawImage(img, 0, 0);

        // Draw all annotations on top
        annotations.forEach((ann) => {
          if (ann.type === 'pen' && ann.paths) {
            ctx.strokeStyle = ann.color;
            ctx.lineWidth = 5;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.shadowColor = ann.color;
            ctx.shadowBlur = 2;

            ann.paths.forEach((path) => {
              if (path.length < 2) return;
              ctx.beginPath();
              ctx.moveTo(path[0].x * compositeCanvas.width, path[0].y * compositeCanvas.height);
              path.forEach((point) => {
                ctx.lineTo(point.x * compositeCanvas.width, point.y * compositeCanvas.height);
              });
              ctx.stroke();
            });

            ctx.shadowBlur = 0;
          } else if (ann.type === 'text' && ann.text && ann.position) {
            ctx.font = 'bold 20px sans-serif';
            ctx.fillStyle = ann.color;
            ctx.strokeStyle = 'white';
            ctx.lineWidth = 3;
            ctx.shadowColor = 'rgba(0,0,0,0.5)';
            ctx.shadowBlur = 4;

            const x = ann.position.x * compositeCanvas.width;
            const y = ann.position.y * compositeCanvas.height;

            ctx.strokeText(ann.text, x, y);
            ctx.fillText(ann.text, x, y);

            ctx.shadowBlur = 0;
          }
        });

        // Convert composite canvas to data URL
        const imageDataUrl = compositeCanvas.toDataURL('image/png');

        // Call the save handler
        await onSave(annotations, message, saveToNotes, imageDataUrl);

        // Reset and exit annotation mode
        setAnnotations([]);
        setAnnotationMode(false);
        setCapturedFrame(null);
        onClose();
      } catch (error) {
        console.error('Error sending annotation:', error);
        alert('Failed to send annotation. Please try again.');
      } finally {
        setIsSaving(false);
      }
    },
    [capturedFrame, annotations, saveToNotes, onSave, onClose]
  );

  const handleUndo = useCallback(() => {
    setAnnotations((prev) => prev.slice(0, -1));
  }, []);

  const handleClearAnnotations = useCallback(() => {
    setAnnotations([]);
  }, []);

  // Draw annotations on canvas
  useEffect(() => {
    if (!annotationMode || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Resize canvas to match container
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      canvas.width = rect.width;
      canvas.height = rect.height;
    }

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw existing annotations
    annotations.forEach((ann) => {
      if (ann.type === 'pen' && ann.paths) {
        ctx.strokeStyle = ann.color;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = ann.color;
        ctx.shadowBlur = 2;

        ann.paths.forEach((path) => {
          if (path.length < 2) return;
          ctx.beginPath();
          ctx.moveTo(path[0].x * canvas.width, path[0].y * canvas.height);
          path.forEach((point) => {
            ctx.lineTo(point.x * canvas.width, point.y * canvas.height);
          });
          ctx.stroke();
        });

        ctx.shadowBlur = 0;
      } else if (ann.type === 'text' && ann.text && ann.position) {
        ctx.font = 'bold 20px sans-serif';
        ctx.fillStyle = ann.color;
        ctx.strokeStyle = 'white';
        ctx.lineWidth = 3;
        ctx.shadowColor = 'rgba(0,0,0,0.5)';
        ctx.shadowBlur = 4;

        const x = ann.position.x * canvas.width;
        const y = ann.position.y * canvas.height;

        ctx.strokeText(ann.text, x, y);
        ctx.fillText(ann.text, x, y);

        ctx.shadowBlur = 0;
      }
    });

    // Draw current path being drawn
    if (isDrawing && currentPath.length > 1) {
      ctx.strokeStyle = activeColor;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = activeColor;
      ctx.shadowBlur = 2;
      ctx.beginPath();
      ctx.moveTo(currentPath[0].x * canvas.width, currentPath[0].y * canvas.height);
      currentPath.forEach((point) => {
        ctx.lineTo(point.x * canvas.width, point.y * canvas.height);
      });
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }, [annotationMode, annotations, currentPath, isDrawing, activeColor]);

  const handleCanvasInteraction = (
    e: React.MouseEvent<HTMLCanvasElement>,
    type: 'down' | 'move' | 'up'
  ) => {
    if (activeTool === 'cursor') return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;

    if (type === 'down') {
      // Handle text tool
      if (activeTool === 'text') {
        const text = prompt('Enter text to add:');
        if (text && text.trim()) {
          const newAnnotation: Annotation = {
            id: `ann-${Date.now()}`,
            type: 'text',
            timestamp_ms: currentTime * 1000,
            frame: Math.floor(currentTime * 30),
            color: activeColor,
            text: text.trim(),
            position: { x, y },
            created_by: 'current-user',
            created_at: { toDate: () => new Date() } as any,
          };
          setAnnotations((prev) => [...prev, newAnnotation]);
        }
        return;
      }

      // Handle pen tool
      if (activeTool === 'pen') {
        setIsDrawing(true);
        setCurrentPath([{ x, y }]);
      }
    } else if (type === 'move') {
      if (!isDrawing || activeTool !== 'pen') return;
      setCurrentPath((prev) => [...prev, { x, y }]);
    } else if (type === 'up') {
      if (!isDrawing) return;

      // Create annotation
      if (currentPath.length > 1 && activeTool === 'pen') {
        const newAnnotation: Annotation = {
          id: `ann-${Date.now()}`,
          type: activeTool,
          timestamp_ms: currentTime * 1000,
          frame: Math.floor(currentTime * 30),
          color: activeColor,
          paths: [currentPath],
          created_by: 'current-user',
          created_at: { toDate: () => new Date() } as any,
        };
        setAnnotations((prev) => [...prev, newAnnotation]);
      }

      setIsDrawing(false);
      setCurrentPath([]);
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
          <div className="flex items-center gap-2">
            <button
              onClick={handleToggleAnnotationMode}
              className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors"
              style={{
                background: annotationMode ? 'var(--caution, #f59e0b)' : 'var(--brand, #0ea5e9)',
              }}
            >
              {annotationMode ? <X size={15} /> : <Pencil size={15} />}
              {annotationMode ? 'Exit Annotate' : 'Annotate'}
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink"
              aria-label="Close"
            >
              <X size={24} />
            </button>
          </div>
        </div>

        {/* Main content */}
        <div className="flex flex-1 gap-4 overflow-hidden">
          {/* Left sidebar - Tools */}
          {annotationMode && (
            <div className="w-64 flex-shrink-0 space-y-4 overflow-y-auto">
              <AnnotationToolbar
                activeTool={activeTool}
                activeColor={activeColor}
                onToolChange={setActiveTool}
                onColorChange={setActiveColor}
                lineWidth={lineWidth}
                onLineWidthChange={setLineWidth}
                onUndo={handleUndo}
                onClear={handleClearAnnotations}
                showPoseOverlay={false}
                onTogglePoseOverlay={() => {}}
                canUndo={annotations.length > 0}
                canRedo={false}
              />

              <MetricsSummaryCard metrics={metrics} />
            </div>
          )}

          {/* Center - Video player or captured frame */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <div
              ref={videoContainerRef}
              className="relative flex-1 w-full overflow-hidden bg-black rounded-lg"
              style={{ position: 'relative' }}
            >
              {annotationMode && capturedFrame ? (
                // Show captured frame when in annotation mode
                <>
                  <img
                    src={capturedFrame}
                    alt="Captured video frame for annotation"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      display: 'block',
                    }}
                  />
                  {/* Annotation Canvas Overlay */}
                  <canvas
                    ref={canvasRef}
                    className="absolute inset-0"
                    style={{
                      cursor: activeTool === 'cursor' ? 'default' : 'crosshair',
                      pointerEvents: 'auto',
                      zIndex: 50,
                      touchAction: 'none',
                    }}
                    onMouseDown={(e) => handleCanvasInteraction(e, 'down')}
                    onMouseMove={(e) => handleCanvasInteraction(e, 'move')}
                    onMouseUp={(e) => handleCanvasInteraction(e, 'up')}
                  />
                </>
              ) : (
                // Show live video player when not annotating
                <ReactPlayer
                  ref={playerRef}
                  url={videoUrl}
                  playing={isPlaying}
                  controls
                  width="100%"
                  height="100%"
                  onProgress={(state) => setCurrentTime(state.playedSeconds)}
                  config={{
                    file: {
                      attributes: {
                        crossOrigin: 'anonymous',
                      },
                    },
                  }}
                />
              )}
            </div>
          </div>

          {/* Right sidebar - Messaging */}
          {annotationMode && (
            <div className="w-96 flex-shrink-0 overflow-y-auto">
              <MessagePanel
                templates={messageTemplates}
                onSendMessage={handleSendAnnotation}
                onSaveToNotes={setSaveToNotes}
                saveToNotes={saveToNotes}
                isSending={isSaving}
              />
            </div>
          )}
        </div>
      </div>

      {/* Hidden canvas for video capture */}
      <canvas ref={captureCanvasRef} style={{ display: 'none' }} />
    </div>
  );
}
