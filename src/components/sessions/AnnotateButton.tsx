/**
 * Annotate Button
 *
 * Opens the video annotation modal for a specific exercise frame
 */

'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, MessageSquare, X } from '@/components/icons';
import { VideoAnnotationModal } from './VideoAnnotationModal';
import { sendAnnotatedFrame } from '@/app/dashboard/physio/sessions/annotation-actions';
import type { Annotation, MetricsSnapshot, MessageTemplate } from '@/types/annotations';

interface AnnotateButtonProps {
  sessionId: string;
  exerciseId: string;
  exerciseName: string;
  patientId: string;
  patientName: string;
  videoUrl?: string;
  currentFrame?: number;
  metrics?: MetricsSnapshot;
}

export function AnnotateButton({
  sessionId,
  exerciseId,
  exerciseName,
  patientId,
  patientName,
  videoUrl,
  currentFrame = 0,
  metrics = {},
}: AnnotateButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Default message templates
  const defaultTemplates: MessageTemplate[] = [
    {
      id: '1',
      category: 'positive',
      text: 'Great work this week!',
      emoji: '👍',
      usage_count: 0,
      workspace_id: '',
      is_default: true,
    },
    {
      id: '2',
      category: 'correction',
      text: 'Slow the movement down',
      emoji: '⚠️',
      usage_count: 0,
      workspace_id: '',
      is_default: true,
    },
    {
      id: '3',
      category: 'instruction',
      text: 'Keep your knee aligned',
      emoji: '📌',
      usage_count: 0,
      workspace_id: '',
      is_default: true,
    },
  ];

  const handleSave = async (
    annotations: Annotation[],
    message?: string,
    saveToNotes?: boolean,
    imageDataUrl?: string
  ) => {
    if (!message) {
      setToast({ ok: false, message: 'Add a message before sending.' });
      return;
    }

    if (!imageDataUrl) {
      setToast({ ok: false, message: 'Could not capture the annotated frame. Please try again.' });
      return;
    }

    setIsSending(true);
    try {
      const result = await sendAnnotatedFrame(
        patientId,
        sessionId,
        exerciseId,
        imageDataUrl,
        message,
        annotations,
        saveToNotes || false
      );

      if (result.ok) {
        setToast({ ok: true, message: `Annotation sent to ${patientName}.` });
        setIsOpen(false);
      } else {
        setToast({ ok: false, message: `Could not send the annotation: ${result.error}` });
      }
    } catch (error) {
      console.error('Error sending annotation:', error);
      setToast({ ok: false, message: 'Could not send the annotation. Please try again.' });
    } finally {
      setIsSending(false);
    }
  };

  if (!videoUrl) {
    return null;
  }

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg bg-sr-primary px-4 py-2 text-sm font-medium text-white hover:bg-sr-primary/90"
      >
        <MessageSquare size={18} />
        Annotate & Send
      </button>

      {isOpen && (
        <VideoAnnotationModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          sessionId={sessionId}
          exerciseId={exerciseId}
          exerciseName={exerciseName}
          videoUrl={videoUrl}
          metrics={metrics}
          messageTemplates={defaultTemplates}
          onSave={handleSave}
        />
      )}

      {toast && (
        <div className="pointer-events-none fixed inset-0 z-60 flex flex-col items-end justify-end p-6">
          <div
            className={`pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-lg border px-4 py-3 shadow-lg ${
              toast.ok ? 'border-sr-green-soft bg-sr-green-soft/60 text-sr-green' : 'border-red-200 bg-red-50 text-red-700'
            }`}
            role="alert"
            aria-live="polite"
          >
            {toast.ok ? <Check size={16} className="mt-0.5 shrink-0" /> : <AlertCircle size={16} className="mt-0.5 shrink-0" />}
            <p className="text-sm font-medium">{toast.message}</p>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-1 shrink-0 rounded p-0.5 opacity-70 transition-opacity hover:opacity-100"
              aria-label="Dismiss"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
