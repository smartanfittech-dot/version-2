/**
 * Exercise Library Sidebar
 *
 * Searchable sidebar showing available exercises.
 * Supports filtering by muscle group, difficulty, and search.
 */

'use client';

import React, { useState, useMemo } from 'react';
import { Search, X, Filter } from '@/components/icons';
import { ExerciseCard, type ExerciseCardData } from './ExerciseCard';

interface ExerciseLibrarySidebarProps {
  exercises: ExerciseCardData[];
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function ExerciseLibrarySidebar({
  exercises,
  isCollapsed = false,
  onToggleCollapse,
}: ExerciseLibrarySidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMuscleGroups, setSelectedMuscleGroups] = useState<string[]>([]);
  const [selectedDifficulty, setSelectedDifficulty] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  // Get unique muscle groups and difficulties
  const muscleGroups = useMemo(() => {
    const groups = new Set<string>();
    exercises.forEach((ex) => ex.muscle_groups.forEach((mg) => groups.add(mg)));
    return Array.from(groups).sort();
  }, [exercises]);

  const difficulties = ['beginner', 'intermediate', 'advanced'];

  // Filter exercises
  const filteredExercises = useMemo(() => {
    return exercises.filter((exercise) => {
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const matchesName = exercise.name.toLowerCase().includes(query);
        const matchesId = exercise.id.toLowerCase().includes(query);
        const matchesTags = exercise.tags.some((tag) =>
          tag.toLowerCase().includes(query)
        );
        if (!matchesName && !matchesId && !matchesTags) return false;
      }

      // Muscle group filter
      if (selectedMuscleGroups.length > 0) {
        const hasMatchingGroup = exercise.muscle_groups.some((mg) =>
          selectedMuscleGroups.includes(mg)
        );
        if (!hasMatchingGroup) return false;
      }

      // Difficulty filter
      if (selectedDifficulty.length > 0) {
        if (!selectedDifficulty.includes(exercise.difficulty)) return false;
      }

      return true;
    });
  }, [exercises, searchQuery, selectedMuscleGroups, selectedDifficulty]);

  const toggleMuscleGroup = (group: string) => {
    setSelectedMuscleGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  };

  const toggleDifficulty = (difficulty: string) => {
    setSelectedDifficulty((prev) =>
      prev.includes(difficulty) ? prev.filter((d) => d !== difficulty) : [...prev, difficulty]
    );
  };

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedMuscleGroups([]);
    setSelectedDifficulty([]);
  };

  const hasActiveFilters =
    searchQuery || selectedMuscleGroups.length > 0 || selectedDifficulty.length > 0;

  if (isCollapsed) {
    return (
      <div className="flex w-12 flex-col items-center border-r border-sr-line bg-sr-page p-2">
        <button
          onClick={onToggleCollapse}
          className="rounded p-2 text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink"
          title="Expand exercise library"
        >
          <Filter size={20} />
        </button>
      </div>
    );
  }

  return (
    <div className="flex w-80 flex-col border-r border-sr-line bg-sr-page">
      {/* Header */}
      <div className="border-b border-sr-line p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-sr-ink">Exercise Library</h2>
          {onToggleCollapse && (
            <button
              onClick={onToggleCollapse}
              className="rounded p-1 text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink"
              title="Collapse sidebar"
            >
              <X size={20} />
            </button>
          )}
        </div>

        {/* Search */}
        <div className="relative mt-3">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-sr-muted"
          />
          <input
            type="text"
            placeholder="Search exercises..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg border border-sr-line bg-white py-2 pl-9 pr-3 text-sm text-sr-ink placeholder-sr-muted focus:border-sr-primary focus:outline-none focus:ring-1 focus:ring-sr-primary"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-sr-muted hover:bg-sr-shelf"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Filter toggle */}
        <button
          onClick={() => setShowFilters(!showFilters)}
          className="mt-2 flex w-full items-center justify-between rounded-lg border border-sr-line bg-white px-3 py-2 text-sm text-sr-ink transition-colors hover:bg-sr-shelf"
        >
          <span className="flex items-center gap-2">
            <Filter size={14} />
            Filters
            {hasActiveFilters && (
              <span className="rounded-full bg-sr-primary px-2 py-0.5 text-xs text-white">
                {(selectedMuscleGroups.length || 0) + (selectedDifficulty.length || 0)}
              </span>
            )}
          </span>
        </button>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="border-b border-sr-line bg-sr-shelf p-4">
          {/* Muscle groups */}
          <div className="mb-4">
            <h3 className="mb-2 text-sm font-semibold text-sr-ink">Muscle Groups</h3>
            <div className="flex flex-wrap gap-2">
              {muscleGroups.map((group) => (
                <button
                  key={group}
                  onClick={() => toggleMuscleGroup(group)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    selectedMuscleGroups.includes(group)
                      ? 'bg-sr-primary text-white'
                      : 'bg-white text-sr-muted hover:bg-sr-page'
                  }`}
                >
                  {group}
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty */}
          <div className="mb-4">
            <h3 className="mb-2 text-sm font-semibold text-sr-ink">Difficulty</h3>
            <div className="flex flex-wrap gap-2">
              {difficulties.map((difficulty) => (
                <button
                  key={difficulty}
                  onClick={() => toggleDifficulty(difficulty)}
                  className={`rounded-full px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    selectedDifficulty.includes(difficulty)
                      ? 'bg-sr-primary text-white'
                      : 'bg-white text-sr-muted hover:bg-sr-page'
                  }`}
                >
                  {difficulty}
                </button>
              ))}
            </div>
          </div>

          {/* Clear filters */}
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="w-full rounded-lg border border-sr-line bg-white px-3 py-2 text-sm text-sr-muted transition-colors hover:bg-sr-page"
            >
              Clear all filters
            </button>
          )}
        </div>
      )}

      {/* Exercise list */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="mb-2 flex items-center justify-between text-sm text-sr-muted">
          <span>
            {filteredExercises.length} exercise{filteredExercises.length !== 1 ? 's' : ''}
          </span>
        </div>

        <div className="space-y-3">
          {filteredExercises.length > 0 ? (
            filteredExercises.map((exercise) => (
              <ExerciseCard key={exercise.id} exercise={exercise} />
            ))
          ) : (
            <div className="rounded-lg border border-dashed border-sr-line bg-white p-8 text-center">
              <p className="text-sm text-sr-muted">
                {hasActiveFilters
                  ? 'No exercises match your filters'
                  : 'No exercises available'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
