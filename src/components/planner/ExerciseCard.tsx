/**
 * Exercise Card
 *
 * Draggable exercise card for the program planner.
 * Shows exercise preview, tags, and metadata.
 */

'use client';

import React from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Clock, Repeat, Target } from '@/components/icons';

export interface ExerciseCardData {
  id: string;
  name: string;
  thumbnail_url?: string;
  muscle_groups: string[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  default_sets?: number;
  default_reps?: number;
  default_duration_sec?: number;
  tags: string[];
  last_used_at?: Date;
}

interface ExerciseCardProps {
  exercise: ExerciseCardData;
  isDragging?: boolean;
  showGripHandle?: boolean;
}

export function ExerciseCard({
  exercise,
  isDragging = false,
  showGripHandle = true,
}: ExerciseCardProps) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: exercise.id,
    data: exercise,
  });

  const style = {
    transform: CSS.Translate.toString(transform),
  };

  const difficultyColors = {
    beginner: 'bg-green-100 text-green-700',
    intermediate: 'bg-yellow-100 text-yellow-700',
    advanced: 'bg-red-100 text-red-700',
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative overflow-hidden rounded-lg border bg-white transition-all ${
        isDragging
          ? 'border-sr-primary shadow-xl'
          : 'border-sr-line hover:border-sr-primary hover:shadow-md'
      }`}
    >
      {/* Drag handle */}
      {showGripHandle && (
        <div
          {...listeners}
          {...attributes}
          className="absolute left-2 top-2 z-10 cursor-grab rounded bg-white/90 p-1 opacity-0 transition-opacity group-hover:opacity-100 active:cursor-grabbing"
        >
          <GripVertical size={16} className="text-sr-muted" />
        </div>
      )}

      {/* Thumbnail */}
      <div className="relative aspect-video w-full overflow-hidden bg-sr-shelf">
        {exercise.thumbnail_url ? (
          <img
            src={exercise.thumbnail_url}
            alt={exercise.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Target size={32} className="text-sr-muted" />
          </div>
        )}

        {/* Difficulty badge */}
        <div
          className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-xs font-medium ${difficultyColors[exercise.difficulty]}`}
        >
          {exercise.difficulty}
        </div>
      </div>

      {/* Content */}
      <div className="p-3">
        <h3 className="font-semibold text-sr-ink line-clamp-1">
          {exercise.name}
        </h3>

        {/* Muscle groups */}
        <div className="mt-2 flex flex-wrap gap-1">
          {exercise.muscle_groups.slice(0, 3).map((group) => (
            <span
              key={group}
              className="rounded-full bg-sr-shelf px-2 py-0.5 text-xs text-sr-muted"
            >
              {group}
            </span>
          ))}
          {exercise.muscle_groups.length > 3 && (
            <span className="rounded-full bg-sr-shelf px-2 py-0.5 text-xs text-sr-muted">
              +{exercise.muscle_groups.length - 3}
            </span>
          )}
        </div>

        {/* Metadata */}
        <div className="mt-3 flex items-center gap-3 text-xs text-sr-muted">
          {exercise.default_sets && exercise.default_reps && (
            <div className="flex items-center gap-1">
              <Repeat size={12} />
              <span>
                {exercise.default_sets} × {exercise.default_reps}
              </span>
            </div>
          )}

          {exercise.default_duration_sec && (
            <div className="flex items-center gap-1">
              <Clock size={12} />
              <span>{exercise.default_duration_sec}s</span>
            </div>
          )}
        </div>

        {/* Last used indicator */}
        {exercise.last_used_at && (
          <div className="mt-2 text-xs text-sr-muted">
            Last used: {formatRelativeDate(exercise.last_used_at)}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Format relative date (e.g., "2 days ago")
 */
function formatRelativeDate(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffDays === 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
  return date.toLocaleDateString();
}
