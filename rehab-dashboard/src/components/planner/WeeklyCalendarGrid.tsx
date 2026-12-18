/**
 * Weekly Calendar Grid
 *
 * 7-day grid with drop zones for exercises.
 * Shows daily program assignments with drag-and-drop support.
 */

'use client';

import React from 'react';
import { useDroppable } from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Plus, Trash2, GripVertical } from '@/components/icons';
import type { ExerciseCardData } from './ExerciseCard';

interface DayExercise extends ExerciseCardData {
  sets: number;
  reps: number;
  duration_sec?: number;
  notes?: string;
}

interface DayProgram {
  date: string; // YYYY-MM-DD
  dayOfWeek: string;
  exercises: DayExercise[];
}

interface WeeklyCalendarGridProps {
  weekProgram: DayProgram[];
  onExerciseRemove: (date: string, exerciseId: string) => void;
  onExerciseUpdate: (date: string, exerciseId: string, updates: Partial<DayExercise>) => void;
}

export function WeeklyCalendarGrid({
  weekProgram,
  onExerciseRemove,
  onExerciseUpdate,
}: WeeklyCalendarGridProps) {
  return (
    <div className="grid grid-cols-7 gap-3">
      {weekProgram.map((day) => (
        <DayColumn
          key={day.date}
          day={day}
          onExerciseRemove={onExerciseRemove}
          onExerciseUpdate={onExerciseUpdate}
        />
      ))}
    </div>
  );
}

interface DayColumnProps {
  day: DayProgram;
  onExerciseRemove: (date: string, exerciseId: string) => void;
  onExerciseUpdate: (date: string, exerciseId: string, updates: Partial<DayExercise>) => void;
}

function DayColumn({ day, onExerciseRemove, onExerciseUpdate }: DayColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: day.date,
    data: { date: day.date },
  });

  const isToday = isDateToday(day.date);

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col rounded-lg border bg-white transition-all ${
        isOver
          ? 'border-sr-primary bg-blue-50'
          : isToday
            ? 'border-sr-primary'
            : 'border-sr-line'
      }`}
    >
      {/* Header */}
      <div
        className={`border-b p-3 ${
          isToday ? 'border-sr-primary bg-sr-primary/5' : 'border-sr-line bg-sr-shelf'
        }`}
      >
        <h3 className="text-sm font-semibold text-sr-ink">{day.dayOfWeek}</h3>
        <p className="mt-0.5 text-xs text-sr-muted">
          {formatDate(day.date)}
          {isToday && <span className="ml-1 text-sr-primary">(Today)</span>}
        </p>
      </div>

      {/* Exercise list */}
      <div className="min-h-[400px] flex-1 space-y-2 p-2">
        <SortableContext
          items={day.exercises.map((ex) => `${day.date}-${ex.id}`)}
          strategy={verticalListSortingStrategy}
        >
          {day.exercises.length > 0 ? (
            day.exercises.map((exercise) => (
              <SortableExerciseItem
                key={exercise.id}
                date={day.date}
                exercise={exercise}
                onRemove={onExerciseRemove}
                onUpdate={onExerciseUpdate}
              />
            ))
          ) : (
            <div className="flex h-32 items-center justify-center rounded-lg border-2 border-dashed border-sr-line bg-sr-shelf/50">
              <div className="text-center">
                <Plus size={24} className="mx-auto text-sr-muted" />
                <p className="mt-2 text-xs text-sr-muted">Drop exercises here</p>
              </div>
            </div>
          )}
        </SortableContext>
      </div>

      {/* Footer stats */}
      {day.exercises.length > 0 && (
        <div className="border-t border-sr-line bg-sr-shelf px-3 py-2 text-xs text-sr-muted">
          {day.exercises.length} exercise{day.exercises.length !== 1 ? 's' : ''}
        </div>
      )}
    </div>
  );
}

interface SortableExerciseItemProps {
  date: string;
  exercise: DayExercise;
  onRemove: (date: string, exerciseId: string) => void;
  onUpdate: (date: string, exerciseId: string, updates: Partial<DayExercise>) => void;
}

function SortableExerciseItem({
  date,
  exercise,
  onRemove,
  onUpdate,
}: SortableExerciseItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: `${date}-${exercise.id}`,
    data: { exercise, date },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative overflow-hidden rounded-lg border bg-white transition-shadow ${
        isDragging
          ? 'border-sr-primary shadow-xl'
          : 'border-sr-line hover:shadow-md'
      }`}
    >
      {/* Drag handle */}
      <div
        {...listeners}
        {...attributes}
        className="absolute left-1 top-1 cursor-grab rounded bg-white p-1 opacity-0 transition-opacity group-hover:opacity-100 active:cursor-grabbing"
      >
        <GripVertical size={12} className="text-sr-muted" />
      </div>

      {/* Remove button */}
      <button
        onClick={() => onRemove(date, exercise.id)}
        className="absolute right-1 top-1 rounded bg-white p-1 text-red-500 opacity-0 transition-opacity hover:bg-red-50 group-hover:opacity-100"
        title="Remove exercise"
      >
        <Trash2 size={12} />
      </button>

      <div className="p-2 pt-6">
        {/* Exercise name */}
        <h4 className="text-sm font-medium text-sr-ink line-clamp-2">
          {exercise.name}
        </h4>

        {/* Sets & Reps */}
        <div className="mt-2 flex gap-2">
          <div className="flex-1">
            <label className="text-xs text-sr-muted">Sets</label>
            <input
              type="number"
              value={exercise.sets}
              onChange={(e) =>
                onUpdate(date, exercise.id, { sets: parseInt(e.target.value) || 1 })
              }
              min="1"
              max="10"
              className="w-full rounded border border-sr-line bg-white px-2 py-1 text-sm text-sr-ink focus:border-sr-primary focus:outline-none focus:ring-1 focus:ring-sr-primary"
            />
          </div>

          <div className="flex-1">
            <label className="text-xs text-sr-muted">Reps</label>
            <input
              type="number"
              value={exercise.reps}
              onChange={(e) =>
                onUpdate(date, exercise.id, { reps: parseInt(e.target.value) || 1 })
              }
              min="1"
              max="100"
              className="w-full rounded border border-sr-line bg-white px-2 py-1 text-sm text-sr-ink focus:border-sr-primary focus:outline-none focus:ring-1 focus:ring-sr-primary"
            />
          </div>
        </div>

        {/* Duration (if applicable) */}
        {exercise.duration_sec !== undefined && (
          <div className="mt-2">
            <label className="text-xs text-sr-muted">Duration (sec)</label>
            <input
              type="number"
              value={exercise.duration_sec}
              onChange={(e) =>
                onUpdate(date, exercise.id, {
                  duration_sec: parseInt(e.target.value) || 0,
                })
              }
              min="0"
              max="600"
              className="w-full rounded border border-sr-line bg-white px-2 py-1 text-sm text-sr-ink focus:border-sr-primary focus:outline-none focus:ring-1 focus:ring-sr-primary"
            />
          </div>
        )}

        {/* Notes */}
        <div className="mt-2">
          <textarea
            value={exercise.notes || ''}
            onChange={(e) => onUpdate(date, exercise.id, { notes: e.target.value })}
            placeholder="Add notes..."
            rows={2}
            className="w-full resize-none rounded border border-sr-line bg-white px-2 py-1 text-xs text-sr-ink placeholder-sr-muted focus:border-sr-primary focus:outline-none focus:ring-1 focus:ring-sr-primary"
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Check if date is today
 */
function isDateToday(dateString: string): boolean {
  const today = new Date();
  const date = new Date(dateString);
  return (
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
  );
}

/**
 * Format date as "Jan 1"
 */
function formatDate(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
