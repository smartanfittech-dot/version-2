/**
 * Session Detail View
 *
 * Displays session exercises with video annotation capabilities.
 */

'use client';

import React, { useState } from 'react';
import { ArrowLeft } from '@/components/icons';
import { useRouter } from 'next/navigation';
import { VideoAnnotationModalV2 } from './VideoAnnotationModal_v2';
import type { MetricsSnapshot, MessageTemplate, Annotation } from '@/types/annotations';

interface Exercise {
  exerciseId: string;
  name: string;
  videoUrl?: string;
  reps?: number;
  sets?: number;
}

interface SessionDetailViewProps {
  sessionId: string;
  sessionData: any;
  patientId: string;
  patientName: string;
}

export default function SessionDetailView({
  sessionId,
  sessionData,
  patientId,
  patientName,
}: SessionDetailViewProps) {
  const router = useRouter();
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Extract exercises from session data
  const exercises: Exercise[] = sessionData?.exercise_ids?.map((id: string, index: number) => {
    // Generate video URL from Firebase Storage
    // Assuming videos are stored as: sessions/{patientId}/{sessionId}/{exerciseId}.mp4
    const videoUrl = sessionData?.video_urls?.[index] ||
      `https://storage.googleapis.com/${process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET}/sessions/${patientId}/${sessionId}/${id}.mp4`;

    return {
      exerciseId: id,
      name: sessionData?.exercise_names?.[index] || `Exercise ${index + 1}`,
      videoUrl,
      reps: sessionData?.reps?.[index],
      sets: sessionData?.sets?.[index],
    };
  }) || [];

  const handleAnnotateExercise = (exercise: Exercise) => {
    setSelectedExercise(exercise);
    setModalOpen(true);
  };

  const handleSaveAnnotations = async (
    annotations: Annotation[],
    message?: string,
    saveToNotes?: boolean,
    imageDataUrl?: string
  ) => {
    if (!selectedExercise || !message) {
      alert('Please enter a message to send to the patient');
      return;
    }

    if (!imageDataUrl) {
      alert('Could not capture the annotated frame. Please try again.');
      return;
    }

    try {
      // Import the server action
      const { sendAnnotatedFrame } = await import('@/app/dashboard/physio/sessions/annotation-actions');

      const result = await sendAnnotatedFrame(
        patientId,
        sessionId,
        selectedExercise.exerciseId,
        imageDataUrl,
        message,
        annotations,
        saveToNotes || false
      );

      if (result.ok) {
        alert('Annotation sent to patient successfully!');
        setModalOpen(false);
      } else {
        alert(`Failed to send annotation: ${result.error}`);
      }
    } catch (error) {
      console.error('Error saving annotations:', error);
      alert('Failed to send annotation');
    }
  };

  // Extract metrics from session data
  const getMetricsForExercise = (exerciseId: string): MetricsSnapshot => {
    const exerciseData = sessionData?.exercises?.[exerciseId] || {};

    return {
      max_heel_height: exerciseData?.max_heel_height,
      longest_hold: exerciseData?.longest_hold,
      angle_at_peak: exerciseData?.angle_at_peak,
      avg_form_score: exerciseData?.avg_form_score || exerciseData?.form_score,
      peak_frame: exerciseData?.peak_frame,
      rep_count: exerciseData?.rep_count || exerciseData?.reps,
      range_of_motion: exerciseData?.range_of_motion,
    };
  };

  const mockTemplates: MessageTemplate[] = [
    {
      id: '1',
      category: 'positive',
      text: 'Great work this week!',
      emoji: '👍',
      usage_count: 150,
      workspace_id: 'workspace1',
      is_default: true,
    },
    {
      id: '2',
      category: 'correction',
      text: 'Keep your knee aligned',
      emoji: '⚠️',
      usage_count: 89,
      workspace_id: 'workspace1',
      is_default: true,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="-mx-4 -mt-6 mb-6 border-b border-sr-line bg-white px-4 py-4 sm:-mx-6 sm:px-6">
        <button
          onClick={() => router.back()}
          className="mb-3 inline-flex items-center gap-2 text-sm text-sr-muted hover:text-sr-ink"
        >
          <ArrowLeft size={16} />
          Back to Sessions
        </button>

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-sr-ink">Session Details</h1>
            <p className="mt-1 text-sm text-sr-muted">
              {patientName} · {new Date(sessionData?.created_at?.toDate?.() || Date.now()).toLocaleDateString()}
            </p>
          </div>
        </div>
      </div>

      {/* Exercises List */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {exercises.length > 0 ? (
          exercises.map((exercise) => (
            <div
              key={exercise.exerciseId}
              className="overflow-hidden rounded-lg border border-sr-line bg-white transition-shadow hover:shadow-md"
            >
              {/* Video Thumbnail */}
              <div className="aspect-video w-full bg-sr-shelf">
                {exercise.videoUrl ? (
                  <video
                    src={exercise.videoUrl}
                    className="h-full w-full object-cover"
                    poster="/images/video-placeholder.jpg"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-sr-muted">
                    No video available
                  </div>
                )}
              </div>

              {/* Exercise Info */}
              <div className="p-4">
                <h3 className="font-semibold text-sr-ink">{exercise.name}</h3>
                {(exercise.sets || exercise.reps) && (
                  <p className="mt-1 text-sm text-sr-muted">
                    {exercise.sets} sets × {exercise.reps} reps
                  </p>
                )}

                <button
                  onClick={() => handleAnnotateExercise(exercise)}
                  className="mt-4 w-full rounded-lg bg-sr-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sr-primary-hover"
                >
                  Annotate Video
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="col-span-full rounded-lg border border-sr-line bg-white p-8 text-center">
            <p className="text-sm text-sr-muted">No exercises found for this session</p>
          </div>
        )}
      </div>

      {/* Video Annotation Modal */}
      {selectedExercise && (
        <VideoAnnotationModalV2
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          sessionId={sessionId}
          exerciseId={selectedExercise.exerciseId}
          exerciseName={selectedExercise.name}
          videoUrl={selectedExercise.videoUrl || ''}
          metrics={getMetricsForExercise(selectedExercise.exerciseId)}
          messageTemplates={mockTemplates}
          onSave={handleSaveAnnotations}
        />
      )}
    </div>
  );
}
