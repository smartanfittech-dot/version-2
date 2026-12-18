/**
 * Message With Media
 *
 * Message bubble component that displays text and media attachments.
 * Supports images, videos, annotated clips, and files.
 */

'use client';

import React, { useState } from 'react';
import type { EnhancedMessage, Attachment, AnnotatedClipAttachment } from '@/types/messaging';
import { formatDistanceToNow } from 'date-fns';
import { Image, Video, FileText, Download, Maximize2 } from '@/components/icons';
import { AnnotatedClipEmbed } from './AnnotatedClipEmbed';
import { initials, avatarPalette } from '@/lib/ui/avatar';

interface MessageWithMediaProps {
  message: EnhancedMessage;
  isOwnMessage: boolean;
  /** False for a message grouped right under one from the same sender - hides the repeated avatar/name. */
  showHeader?: boolean;
  onAttachmentClick?: (attachment: Attachment) => void;
}

export function MessageWithMedia({
  message,
  isOwnMessage,
  showHeader = true,
  onAttachmentClick,
}: MessageWithMediaProps) {
  const timeAgo = message.created_at?.toDate
    ? formatDistanceToNow(message.created_at.toDate(), { addSuffix: true })
    : 'recently';
  const palette = avatarPalette(message.sender_uid);

  return (
    <div className={`flex gap-2.5 ${isOwnMessage ? 'flex-row-reverse' : 'flex-row'}`}>
      {/* Avatar - reserves its width even when hidden, so grouped messages still line up */}
      <div className="w-8 flex-shrink-0">
        {!isOwnMessage && showHeader && (
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${palette.bg} ${palette.text}`}
          >
            {initials(message.sender_name)}
          </div>
        )}
      </div>

      {/* Message content */}
      <div className={`flex max-w-[70%] flex-col gap-1 ${isOwnMessage ? 'items-end' : 'items-start'}`}>
        {/* Sender name */}
        {!isOwnMessage && showHeader && (
          <span className="px-1 text-xs font-medium text-sr-ink">{message.sender_name}</span>
        )}

        {/* Message bubble */}
        <div
          className={`px-3.5 py-2 shadow-sm ${
            isOwnMessage
              ? `bg-sr-primary text-white ${showHeader ? 'rounded-2xl rounded-tr-md' : 'rounded-2xl'}`
              : `border border-sr-line bg-white text-sr-ink ${showHeader ? 'rounded-2xl rounded-tl-md' : 'rounded-2xl'}`
          }`}
        >
          {/* Text */}
          {message.text && (
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.text}</p>
          )}

          {/* Attachments */}
          {message.attachments.length > 0 && (
            <div className={`space-y-2 ${message.text ? 'mt-2' : ''}`}>
              {message.attachments.map((attachment, index) => (
                <AttachmentDisplay
                  key={attachment.id || `${message.id}_${index}`}
                  attachment={attachment}
                  onClick={() => onAttachmentClick?.(attachment)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Timestamp */}
        <span className="px-1 text-[11px] text-sr-muted">{timeAgo}</span>
      </div>
    </div>
  );
}

interface AttachmentDisplayProps {
  attachment: Attachment;
  onClick?: () => void;
}

function AttachmentDisplay({ attachment, onClick }: AttachmentDisplayProps) {
  const [imageError, setImageError] = useState(false);

  switch (attachment.type) {
    case 'image':
      return (
        <button
          onClick={onClick}
          className="group relative overflow-hidden rounded-lg"
        >
          {!imageError ? (
            <img
              src={attachment.url}
              alt={attachment.file_name || 'Image'}
              className="max-h-64 w-full object-cover transition-transform group-hover:scale-105"
              onError={() => setImageError(true)}
            />
          ) : (
            <div className="flex h-32 items-center justify-center rounded-lg bg-sr-shelf">
              <Image size={32} className="text-sr-muted" />
            </div>
          )}
          <div className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-opacity group-hover:bg-black/20 group-hover:opacity-100">
            <div className="rounded-full bg-white p-2">
              <Maximize2 size={20} className="text-sr-ink" />
            </div>
          </div>
        </button>
      );

    case 'video':
      return (
        <button
          onClick={onClick}
          className="group relative overflow-hidden rounded-lg bg-black"
        >
          <video
            src={attachment.url}
            className="max-h-64 w-full"
            controls={false}
            preload="metadata"
          />
          <div className="absolute inset-0 flex items-center justify-center bg-black/20">
            <div className="rounded-full bg-white p-3">
              <Video size={24} className="text-sr-ink" />
            </div>
          </div>
        </button>
      );

    case 'annotated_clip':
      return (
        <AnnotatedClipEmbed
          imageUrl={attachment.url}
          annotations={(attachment as AnnotatedClipAttachment).metadata.annotations}
          sessionId={(attachment as AnnotatedClipAttachment).metadata.session_id}
          exerciseId={(attachment as AnnotatedClipAttachment).metadata.exercise_id}
          exerciseName={(attachment as AnnotatedClipAttachment).metadata.exercise_name}
          onExpandToAnnotationView={onClick}
        />
      );

    case 'file':
      return (
        <button
          onClick={onClick}
          className="flex items-center gap-3 rounded-lg border border-sr-line bg-sr-shelf p-3 transition-colors hover:bg-white"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded bg-white">
            <FileText size={20} className="text-sr-muted" />
          </div>
          <div className="min-w-0 flex-1 text-left">
            <p className="truncate text-sm font-medium text-sr-ink">
              {attachment.file_name || 'Unknown file'}
            </p>
            {attachment.file_size && (
              <p className="text-xs text-sr-muted">
                {formatFileSize(attachment.file_size)}
              </p>
            )}
          </div>
          <Download size={18} className="text-sr-muted" />
        </button>
      );

    default:
      return null;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
