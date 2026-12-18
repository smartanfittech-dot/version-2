/**
 * Annotated Clip Embed
 *
 * Inline preview for an annotated frame sent in a message: a still video
 * frame with the physio's annotations already drawn onto it server-side.
 * Expands to the full annotation view on click.
 *
 * There is no separate video to play - every send path (annotate-and-send)
 * only ever produces one composited PNG, so this renders an image rather
 * than a <video>.
 */

'use client';

import React from 'react';
import { Maximize2, Download } from '@/components/icons';
import type { Annotation } from '@/types/annotations';

interface AnnotatedClipEmbedProps {
  imageUrl: string;
  annotations: Annotation[];
  sessionId: string;
  exerciseId: string;
  exerciseName: string;
  onExpandToAnnotationView?: () => void;
}

export function AnnotatedClipEmbed({
  imageUrl,
  annotations,
  sessionId,
  exerciseName,
  onExpandToAnnotationView,
}: AnnotatedClipEmbedProps) {
  // The signed Storage URL isn't CORS-enabled for this origin, so fetching it
  // as a blob (to force a save-as) fails. Opening it directly is a plain
  // navigation, which isn't subject to CORS - the user can view or
  // right-click-save it from the new tab.
  const handleDownload = () => {
    window.open(imageUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="group relative overflow-hidden rounded-lg border border-sr-line bg-black">
      <div className="relative aspect-video w-full">
        <img src={imageUrl} alt={exerciseName} className="h-full w-full object-contain" />

        {/* Annotation count badge */}
        {annotations.length > 0 && (
          <div className="absolute left-3 top-3 rounded-full bg-sr-primary px-2.5 py-1 text-xs font-medium text-white shadow-md">
            {annotations.length} annotation{annotations.length !== 1 ? 's' : ''}
          </div>
        )}
      </div>

      {/* Info bar */}
      <div className="flex items-center justify-between border-t border-sr-line bg-sr-shelf p-3">
        <div className="flex-1">
          <p className="text-sm font-medium text-sr-ink">{exerciseName}</p>
          <p className="mt-0.5 text-xs text-sr-muted">
            Session {sessionId.slice(0, 8)}
          </p>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2">
          {onExpandToAnnotationView && (
            <button
              onClick={onExpandToAnnotationView}
              className="rounded p-1.5 text-sr-muted transition-colors hover:bg-sr-page hover:text-sr-ink"
              title="Open in annotation view"
            >
              <Maximize2 size={16} />
            </button>
          )}

          <button
            onClick={handleDownload}
            className="rounded p-1.5 text-sr-muted transition-colors hover:bg-sr-page hover:text-sr-ink"
            title="Download image"
          >
            <Download size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
