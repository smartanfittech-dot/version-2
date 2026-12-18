/**
 * Visual Program Planner
 *
 * Main container for the visual program planner.
 * 3-column layout with drag-and-drop exercise planning.
 */

'use client';

import React, { useState, useCallback } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import { ExerciseLibrarySidebar } from './ExerciseLibrarySidebar';
import { WeeklyCalendarGrid } from './WeeklyCalendarGrid';
import { SuggestedChangeBanner } from './SuggestedChangeBanner';
import { PlannerActions } from './PlannerActions';
import { ExerciseCard, type ExerciseCardData } from './ExerciseCard';
import type { ProgramSuggestion } from '@/types/planner';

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

interface VisualProgramPlannerProps {
  patientId: string;
  patientName: string;
  exercises: ExerciseCardData[];
  initialProgram?: DayProgram[];
  suggestions?: ProgramSuggestion[];
  onSave: (weekProgram: DayProgram[]) => Promise<void>;
  onSaveTemplate: (templateName: string, weekProgram: DayProgram[]) => Promise<void>;
  onNotifyPatient: (weekProgram: DayProgram[], message?: string) => Promise<void>;
  onAcceptSuggestion?: (suggestion: ProgramSuggestion) => void;
  onDismissSuggestion?: (suggestionId: string) => void;
}

export function VisualProgramPlanner({
  patientId,
  patientName,
  exercises,
  initialProgram,
  suggestions = [],
  onSave,
  onSaveTemplate,
  onNotifyPatient,
  onAcceptSuggestion,
  onDismissSuggestion,
}: VisualProgramPlannerProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Current week start (Monday)
  const [currentWeekStart, setCurrentWeekStart] = useState(() => {
    const today = new Date();
    const monday = new Date(today);
    monday.setDate(today.getDate() - today.getDay() + 1);
    return monday.toISOString().split('T')[0];
  });

  // Initialize week program
  const [weekProgram, setWeekProgram] = useState<DayProgram[]>(() => {
    if (initialProgram) return initialProgram;

    // Generate empty week
    const program: DayProgram[] = [];
    const weekStart = new Date(currentWeekStart);
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

    for (let i = 0; i < 7; i++) {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + i);
      program.push({
        date: date.toISOString().split('T')[0],
        dayOfWeek: days[i],
        exercises: [],
      });
    }

    return program;
  });

  const [originalProgram] = useState<DayProgram[]>(weekProgram);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor)
  );

  // Check if there are changes
  const hasChanges = JSON.stringify(weekProgram) !== JSON.stringify(originalProgram);

  // Handle drag start
  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  // Handle drag end
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over) return;

    const activeData = active.data.current as any;
    const overData = over.data.current as any;

    // Dragging from library to calendar
    if (activeData && !activeData.date && overData?.date) {
      const exercise = activeData as ExerciseCardData;
      const targetDate = overData.date as string;

      setWeekProgram((prev) =>
        prev.map((day) =>
          day.date === targetDate
            ? {
                ...day,
                exercises: [
                  ...day.exercises,
                  {
                    ...exercise,
                    sets: exercise.default_sets || 3,
                    reps: exercise.default_reps || 10,
                    duration_sec: exercise.default_duration_sec,
                    notes: '',
                  },
                ],
              }
            : day
        )
      );
    }

    // Reordering within same day
    if (activeData?.date && overData?.date && activeData.date === overData.date) {
      const date = activeData.date;
      const day = weekProgram.find((d) => d.date === date);
      if (!day) return;

      const oldIndex = day.exercises.findIndex(
        (ex) => `${date}-${ex.id}` === active.id
      );
      const newIndex = day.exercises.findIndex(
        (ex) => `${date}-${ex.id}` === over.id
      );

      if (oldIndex !== -1 && newIndex !== -1) {
        setWeekProgram((prev) =>
          prev.map((d) =>
            d.date === date
              ? { ...d, exercises: arrayMove(d.exercises, oldIndex, newIndex) }
              : d
          )
        );
      }
    }
  };

  // Handle exercise removal
  const handleExerciseRemove = useCallback((date: string, exerciseId: string) => {
    setWeekProgram((prev) =>
      prev.map((day) =>
        day.date === date
          ? {
              ...day,
              exercises: day.exercises.filter((ex) => ex.id !== exerciseId),
            }
          : day
      )
    );
  }, []);

  // Handle exercise update
  const handleExerciseUpdate = useCallback(
    (date: string, exerciseId: string, updates: Partial<DayExercise>) => {
      setWeekProgram((prev) =>
        prev.map((day) =>
          day.date === date
            ? {
                ...day,
                exercises: day.exercises.map((ex) =>
                  ex.id === exerciseId ? { ...ex, ...updates } : ex
                ),
              }
            : day
        )
      );
    },
    []
  );

  // Handle save template
  const handleSaveTemplate = async (templateName: string) => {
    await onSaveTemplate(templateName, weekProgram);
  };

  // Handle notify patient
  const handleNotifyPatient = async (message?: string) => {
    setIsSaving(true);
    try {
      await onSave(weekProgram);
      await onNotifyPatient(weekProgram, message);
    } finally {
      setIsSaving(false);
    }
  };

  // Handle reset
  const handleReset = () => {
    if (confirm('Reset all changes?')) {
      setWeekProgram(originalProgram);
    }
  };

  // Handle week navigation
  const handleNavigateWeek = (direction: 'prev' | 'next') => {
    const current = new Date(currentWeekStart);
    current.setDate(current.getDate() + (direction === 'next' ? 7 : -7));
    setCurrentWeekStart(current.toISOString().split('T')[0]);

    // TODO: Load program for new week
  };

  // Get active exercise for drag overlay
  const activeExercise = activeId
    ? exercises.find((ex) => ex.id === activeId) ||
      weekProgram
        .flatMap((day) => day.exercises)
        .find((ex) => activeId.endsWith(ex.id))
    : null;

  return (
    <div className="flex h-full flex-col bg-sr-page">
      {/* Header */}
      <div className="border-b border-sr-line bg-white px-6 py-4">
        <h1 className="text-xl font-bold text-sr-ink">Program Planner</h1>
        <p className="mt-1 text-sm text-sr-muted">{patientName}</p>
      </div>

      {/* Suggestions banner */}
      {suggestions.length > 0 && (
        <div className="border-b border-sr-line p-4">
          <SuggestedChangeBanner
            suggestions={suggestions}
            onAccept={onAcceptSuggestion || (() => {})}
            onDismiss={onDismissSuggestion || (() => {})}
            onDismissAll={() => {
              suggestions.forEach((s) => onDismissSuggestion?.(s.id));
            }}
          />
        </div>
      )}

      {/* Actions bar */}
      <PlannerActions
        hasChanges={hasChanges}
        onSaveTemplate={handleSaveTemplate}
        onNotifyPatient={handleNotifyPatient}
        onReset={handleReset}
        onNavigateWeek={handleNavigateWeek}
        currentWeekStart={currentWeekStart}
        isSaving={isSaving}
      />

      {/* Main content */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="flex flex-1 overflow-hidden">
          {/* Exercise library sidebar */}
          <ExerciseLibrarySidebar
            exercises={exercises}
            isCollapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
          />

          {/* Calendar grid */}
          <div className="flex-1 overflow-y-auto p-6">
            <WeeklyCalendarGrid
              weekProgram={weekProgram}
              onExerciseRemove={handleExerciseRemove}
              onExerciseUpdate={handleExerciseUpdate}
            />
          </div>
        </div>

        {/* Drag overlay */}
        <DragOverlay>
          {activeExercise ? (
            <ExerciseCard exercise={activeExercise} isDragging showGripHandle={false} />
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
