/**
 * Attachment Lightbox
 *
 * Full-screen preview opened when a message attachment is clicked.
 * Nothing wired this up before - `onAttachmentClick` was never passed
 * down from the messaging page, so "expand" did nothing.
 */

'use client';

import React from 'react';
import { X, Download } from '@/components/icons';
import type { Attachment } from '@/types/messaging';

interface AttachmentLightboxProps {
  attachment: Attachment;
  onClose: () => void;
}

export function AttachmentLightbox({ attachment, onClose }: AttachmentLightboxProps) {
  const isViewable = attachment.type === 'image' || attachment.type === 'annotated_clip';

  // Signed Storage URLs aren't CORS-enabled for this origin, so fetching them
  // as a blob to force a save-as fails. Opening the URL directly is a plain
  // navigation, which browsers don't subject to CORS - the user can view or
  // right-click-save it from there.
  const handleOpenOriginal = () => {
    window.open(attachment.url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-6"
      onClick={onClose}
    >
      <div className="relative max-h-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
        <div className="absolute -top-12 right-0 flex items-center gap-2">
          <button
            onClick={handleOpenOriginal}
            className="rounded-full bg-white/10 p-2 text-white transition-colors hover:bg-white/20"
            aria-label="Open original"
            title="Open original in a new tab"
          >
            <Download size={20} />
          </button>
          <button
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-white transition-colors hover:bg-white/20"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {isViewable ? (
          <img
            src={attachment.url}
            alt={attachment.file_name || 'Attachment'}
            className="max-h-[85vh] max-w-full rounded-lg object-contain"
          />
        ) : (
          <div className="rounded-lg bg-white p-6 text-center text-sm text-sr-ink">
            <p className="mb-3">This file can&apos;t be previewed here.</p>
            <button
              onClick={handleOpenOriginal}
              className="rounded-lg bg-sr-primary px-4 py-2 text-sm font-semibold text-white"
            >
              Open file
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
