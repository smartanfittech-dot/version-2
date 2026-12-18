/**
 * Video Player With Annotations
 *
 * Video player with canvas overlay for drawing annotations.
 * Supports frame-by-frame playback, annotation display, and pose overlay.
 */

'use client';

import React, { useRef, useState, useEffect, forwardRef, useImperativeHandle } from 'react';
import ReactPlayer from 'react-player';
import type { Annotation, Point, VideoPlayerState, PoseOverlayConfig } from '@/types/annotations';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX } from '@/components/icons';
import { PoseOverlay, generateExamplePoseData } from './PoseOverlay';

export interface VideoPlayerWithAnnotationsHandle {
  /** The current video frame composited with the annotation overlay, as a PNG data URL. */
  captureFrame: () => string | null;
}

interface VideoPlayerWithAnnotationsProps {
  videoUrl: string;
  annotations: Annotation[];
  playerState: VideoPlayerState;
  onPlayerStateChange: (state: Partial<VideoPlayerState>) => void;
  onCanvasClick?: (point: Point) => void;
  onCanvasMouseMove?: (point: Point) => void;
  onCanvasMouseDown?: (point: Point) => void;
  onCanvasMouseUp?: (point: Point) => void;
  showPoseOverlay?: boolean;
  poseConfig?: PoseOverlayConfig;
  activeTool?: 'cursor' | 'pen' | 'text' | 'arrow' | 'circle';
}

export const VideoPlayerWithAnnotations = forwardRef<
  VideoPlayerWithAnnotationsHandle,
  VideoPlayerWithAnnotationsProps
>(function VideoPlayerWithAnnotations(
  {
    videoUrl,
    annotations,
    playerState,
    onPlayerStateChange,
    onCanvasClick,
    onCanvasMouseMove,
    onCanvasMouseDown,
    onCanvasMouseUp,
    showPoseOverlay = true,
    poseConfig,
    activeTool = 'cursor',
  },
  ref
) {
  const playerRef = useRef<ReactPlayer>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  useImperativeHandle(ref, () => ({
    captureFrame: () => {
      const video = playerRef.current?.getInternalPlayer() as HTMLVideoElement | null;
      if (!video || !canvasRef.current || dimensions.width === 0 || dimensions.height === 0) {
        return null;
      }

      try {
        const composite = document.createElement('canvas');
        composite.width = dimensions.width;
        composite.height = dimensions.height;

        const ctx = composite.getContext('2d');
        if (!ctx) return null;

        ctx.drawImage(video, 0, 0, composite.width, composite.height);
        ctx.drawImage(canvasRef.current, 0, 0, composite.width, composite.height);

        return composite.toDataURL('image/png');
      } catch (error) {
        // Most likely a tainted canvas from a cross-origin video without CORS
        // headers on the response, even with crossOrigin='anonymous' requested.
        console.error('[VideoPlayerWithAnnotations] Failed to capture frame:', error);
        return null;
      }
    },
  }));

  // Update canvas dimensions
  useEffect(() => {
    const updateDimensions = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const { width, height } = rect;

        console.log('[VideoPlayer] Container dimensions:', { width, height });

        if (width > 0 && height > 0) {
          setDimensions({ width, height });

          // Also update canvas element dimensions directly
          if (canvasRef.current) {
            canvasRef.current.width = width;
            canvasRef.current.height = height;
            console.log('[VideoPlayer] Canvas dimensions set to:', { width, height });
          }
        }
      }
    };

    // Initial update with delay to ensure container is rendered
    const timer = setTimeout(updateDimensions, 100);

    // Also try immediately
    updateDimensions();

    // Update on window resize
    window.addEventListener('resize', updateDimensions);

    // Also use ResizeObserver for more reliable updates
    let resizeObserver: ResizeObserver | null = null;
    if (containerRef.current) {
      resizeObserver = new ResizeObserver(() => {
        console.log('[VideoPlayer] ResizeObserver triggered');
        updateDimensions();
      });
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updateDimensions);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }, []);

  // Draw annotations on canvas
  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Get annotations at current timestamp (±500ms tolerance)
    const currentAnnotations = annotations.filter(
      (a) => Math.abs(a.timestamp_ms - playerState.currentTime) <= 500
    );

    // Draw each annotation
    currentAnnotations.forEach((annotation) => {
      drawAnnotation(ctx, annotation, dimensions);
    });
  }, [annotations, playerState.currentTime, dimensions]);

  // Handle canvas interactions
  const handleCanvasInteraction = (
    event: React.MouseEvent<HTMLCanvasElement>,
    handler?: (point: Point) => void
  ) => {
    if (!handler || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();

    // Convert to normalized coordinates (0-1)
    const point: Point = {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    };

    handler(point);
  };

  const handlePlayPause = () => {
    onPlayerStateChange({ isPlaying: !playerState.isPlaying });
  };

  const handleSeek = (seconds: number) => {
    const newTime = Math.max(0, Math.min(playerState.duration, playerState.currentTime + seconds));
    onPlayerStateChange({ currentTime: newTime });
    playerRef.current?.seekTo(newTime / 1000, 'seconds');
  };

  const handleProgress = (state: { playedSeconds: number }) => {
    const currentTime = state.playedSeconds * 1000; // Convert to milliseconds
    const currentFrame = Math.floor(currentTime / (1000 / 30)); // Assuming 30 FPS
    onPlayerStateChange({ currentTime, currentFrame });
  };

  const handleDuration = (duration: number) => {
    const durationMs = duration * 1000;
    const totalFrames = Math.floor(durationMs / (1000 / 30));
    onPlayerStateChange({ duration: durationMs, totalFrames });
  };

  const handleVolumeToggle = () => {
    onPlayerStateChange({ volume: playerState.volume > 0 ? 0 : 0.5 });
  };

  const handleVideoReady = () => {
    console.log('[VideoPlayer] Video ready, updating dimensions');
    // Force dimension update when video is ready
    setTimeout(() => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const { width, height } = rect;
        console.log('[VideoPlayer] Video ready - dimensions:', { width, height });

        if (width > 0 && height > 0) {
          setDimensions({ width, height });
          if (canvasRef.current) {
            canvasRef.current.width = width;
            canvasRef.current.height = height;
          }
        }
      }
    }, 200);
  };

  return (
    <div className="flex h-full w-full flex-col rounded-lg border border-sr-line bg-black">
      {/* Video container */}
      <div ref={containerRef} className="relative flex-1 w-full overflow-hidden bg-black">
        {/* React Player */}
        <ReactPlayer
          ref={playerRef}
          url={videoUrl}
          playing={playerState.isPlaying}
          volume={playerState.volume}
          playbackRate={playerState.playbackRate}
          onProgress={handleProgress}
          onDuration={handleDuration}
          onReady={handleVideoReady}
          width="100%"
          height="100%"
          style={{ position: 'absolute', top: 0, left: 0 }}
          config={{
            file: {
              attributes: {
                crossOrigin: 'anonymous',
              },
            },
          }}
        />

        {/* Pose overlay (3D skeleton) */}
        {showPoseOverlay && poseConfig && dimensions.width > 0 && (
          <PoseOverlay
            poseData={generateExamplePoseData(playerState.currentFrame, 'smplx')}
            config={poseConfig}
            dimensions={dimensions}
            currentFrame={playerState.currentFrame}
          />
        )}

        {/* Canvas overlay for annotations */}
        <canvas
          ref={canvasRef}
          width={dimensions.width}
          height={dimensions.height}
          className="absolute left-0 top-0 h-full w-full"
          style={{
            cursor: activeTool === 'cursor' ? 'default' : 'crosshair',
            pointerEvents: activeTool === 'cursor' ? 'none' : 'auto',
            imageRendering: 'crisp-edges',
            zIndex: 20,
          }}
          onClick={(e) => handleCanvasInteraction(e, onCanvasClick)}
          onMouseMove={(e) => handleCanvasInteraction(e, onCanvasMouseMove)}
          onMouseDown={(e) => handleCanvasInteraction(e, onCanvasMouseDown)}
          onMouseUp={(e) => handleCanvasInteraction(e, onCanvasMouseUp)}
        />
      </div>

      {/* Controls */}
      <div className="flex items-center gap-3 border-t border-sr-line bg-sr-ink px-4 py-3">
        {/* Play/Pause */}
        <button
          onClick={handlePlayPause}
          className="rounded p-1.5 text-white transition-colors hover:bg-white/10"
          aria-label={playerState.isPlaying ? 'Pause' : 'Play'}
        >
          {playerState.isPlaying ? <Pause size={20} /> : <Play size={20} />}
        </button>

        {/* Frame controls */}
        <button
          onClick={() => handleSeek(-1000 / 30)} // Go back 1 frame
          className="rounded p-1 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          aria-label="Previous frame"
        >
          <SkipBack size={16} />
        </button>

        <button
          onClick={() => handleSeek(1000 / 30)} // Go forward 1 frame
          className="rounded p-1 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          aria-label="Next frame"
        >
          <SkipForward size={16} />
        </button>

        {/* Time display */}
        <div className="flex-1 text-center text-xs text-white/70">
          <span className="tabular-nums">
            {formatTime(playerState.currentTime)} / {formatTime(playerState.duration)}
          </span>
          <span className="mx-2">·</span>
          <span className="tabular-nums">
            Frame {playerState.currentFrame} / {playerState.totalFrames}
          </span>
        </div>

        {/* Playback speed */}
        <select
          value={playerState.playbackRate}
          onChange={(e) => onPlayerStateChange({ playbackRate: parseFloat(e.target.value) })}
          className="rounded bg-white/10 px-2 py-1 text-xs text-white"
        >
          <option value="0.25">0.25x</option>
          <option value="0.5">0.5x</option>
          <option value="1">1x</option>
          <option value="1.5">1.5x</option>
          <option value="2">2x</option>
        </select>

        {/* Volume */}
        <button
          onClick={handleVolumeToggle}
          className="rounded p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          aria-label={playerState.volume > 0 ? 'Mute' : 'Unmute'}
        >
          {playerState.volume > 0 ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
      </div>
    </div>
  );
});

/**
 * Draw annotation on canvas
 */
function drawAnnotation(
  ctx: CanvasRenderingContext2D,
  annotation: Annotation,
  dimensions: { width: number; height: number }
) {
  ctx.strokeStyle = annotation.color;
  ctx.fillStyle = annotation.color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (annotation.type) {
    case 'pen':
      if (annotation.paths) {
        annotation.paths.forEach((path) => {
          if (path.length < 2) return;
          ctx.beginPath();
          ctx.moveTo(path[0].x * dimensions.width, path[0].y * dimensions.height);
          path.slice(1).forEach((point) => {
            ctx.lineTo(point.x * dimensions.width, point.y * dimensions.height);
          });
          ctx.stroke();
        });
      }
      break;

    case 'text':
      if (annotation.text && annotation.position) {
        ctx.font = '16px Inter, sans-serif';
        ctx.fillText(
          annotation.text,
          annotation.position.x * dimensions.width,
          annotation.position.y * dimensions.height
        );
      }
      break;

    case 'arrow':
      if (annotation.start && annotation.end) {
        drawArrow(
          ctx,
          annotation.start.x * dimensions.width,
          annotation.start.y * dimensions.height,
          annotation.end.x * dimensions.width,
          annotation.end.y * dimensions.height
        );
      }
      break;

    case 'circle':
      if (annotation.center && annotation.radius) {
        ctx.beginPath();
        ctx.arc(
          annotation.center.x * dimensions.width,
          annotation.center.y * dimensions.height,
          annotation.radius * Math.min(dimensions.width, dimensions.height),
          0,
          2 * Math.PI
        );
        ctx.stroke();
      }
      break;
  }
}

/**
 * Draw arrow
 */
function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number
) {
  const headLength = 15;
  const angle = Math.atan2(y2 - y1, x2 - x1);

  // Draw line
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Draw arrowhead
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLength * Math.cos(angle - Math.PI / 6),
    y2 - headLength * Math.sin(angle - Math.PI / 6)
  );
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLength * Math.cos(angle + Math.PI / 6),
    y2 - headLength * Math.sin(angle + Math.PI / 6)
  );
  ctx.stroke();
}

/**
 * Format time in mm:ss format
 */
function formatTime(milliseconds: number): string {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
