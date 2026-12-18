/**
 * Suggested Change Banner
 *
 * Displays AI-driven program suggestions based on patient metrics.
 * Shows one suggestion at a time with accept/dismiss actions.
 */

'use client';

import React from 'react';
import { Lightbulb, X, Check, ChevronRight, ChevronLeft } from '@/components/icons';
import type { ProgramSuggestion } from '@/types/planner';

interface SuggestedChangeBannerProps {
  suggestions: ProgramSuggestion[];
  onAccept: (suggestion: ProgramSuggestion) => void;
  onDismiss: (suggestionId: string) => void;
  onDismissAll?: () => void;
}

export function SuggestedChangeBanner({
  suggestions,
  onAccept,
  onDismiss,
  onDismissAll,
}: SuggestedChangeBannerProps) {
  const [currentIndex, setCurrentIndex] = React.useState(0);

  if (suggestions.length === 0) return null;

  const currentSuggestion = suggestions[currentIndex];

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % suggestions.length);
  };

  const handlePrevious = () => {
    setCurrentIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
  };

  const handleAccept = () => {
    onAccept(currentSuggestion);
    if (suggestions.length > 1) {
      setCurrentIndex((prev) => Math.min(prev, suggestions.length - 2));
    }
  };

  const handleDismiss = () => {
    onDismiss(currentSuggestion.id);
    if (suggestions.length > 1) {
      setCurrentIndex((prev) => Math.min(prev, suggestions.length - 2));
    }
  };

  const bgColorClass = getSuggestionTypeColor(currentSuggestion.type).bg;
  const textColorClass = getSuggestionTypeColor(currentSuggestion.type).text;
  const iconColorClass = getSuggestionTypeColor(currentSuggestion.type).icon;

  return (
    <div className={`overflow-hidden rounded-lg border ${bgColorClass}`}>
      <div className="flex items-start gap-4 p-4">
        {/* Icon */}
        <div className={`rounded-full p-2 ${iconColorClass}`}>
          <Lightbulb size={20} />
        </div>

        {/* Content */}
        <div className="flex-1">
          <div className="flex items-start justify-between">
            <div>
              <h3 className={`text-sm font-semibold ${textColorClass}`}>
                {getSuggestionTypeLabel(currentSuggestion.type)}
              </h3>
              <p className={`mt-1 text-sm ${textColorClass}`}>
                {currentSuggestion.description}
              </p>

              {/* Reason */}
              <p className="mt-2 text-xs opacity-75">
                <strong>Why:</strong> {currentSuggestion.reason}
              </p>

              {/* Affected exercises */}
              {currentSuggestion.affected_exercises &&
                currentSuggestion.affected_exercises.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {currentSuggestion.affected_exercises.map((exerciseId) => (
                      <span
                        key={exerciseId}
                        className="rounded-full bg-white/50 px-2 py-1 text-xs font-medium"
                      >
                        {exerciseId}
                      </span>
                    ))}
                  </div>
                )}
            </div>

            {/* Close all button */}
            {onDismissAll && (
              <button
                onClick={onDismissAll}
                className="rounded p-1 opacity-60 transition-opacity hover:opacity-100"
                title="Dismiss all suggestions"
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* Actions */}
          <div className="mt-4 flex items-center gap-2">
            <button
              onClick={handleAccept}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-sm font-medium text-sr-ink shadow-sm transition-all hover:shadow-md"
            >
              <Check size={14} />
              Apply suggestion
            </button>

            <button
              onClick={handleDismiss}
              className="rounded-lg border border-white/50 bg-white/20 px-4 py-2 text-sm font-medium transition-all hover:bg-white/30"
            >
              Dismiss
            </button>

            {/* Navigation */}
            {suggestions.length > 1 && (
              <div className="ml-auto flex items-center gap-2">
                <button
                  onClick={handlePrevious}
                  className="rounded p-1 transition-all hover:bg-white/20"
                  disabled={currentIndex === 0}
                >
                  <ChevronLeft size={16} />
                </button>

                <span className="text-xs font-medium">
                  {currentIndex + 1} / {suggestions.length}
                </span>

                <button
                  onClick={handleNext}
                  className="rounded p-1 transition-all hover:bg-white/20"
                  disabled={currentIndex === suggestions.length - 1}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Get color classes for suggestion type
 */
function getSuggestionTypeColor(type: string): {
  bg: string;
  text: string;
  icon: string;
} {
  switch (type) {
    case 'increase_volume':
      return {
        bg: 'border-green-200 bg-green-50',
        text: 'text-green-900',
        icon: 'bg-green-200 text-green-700',
      };
    case 'decrease_volume':
      return {
        bg: 'border-orange-200 bg-orange-50',
        text: 'text-orange-900',
        icon: 'bg-orange-200 text-orange-700',
      };
    case 'swap_exercise':
      return {
        bg: 'border-blue-200 bg-blue-50',
        text: 'text-blue-900',
        icon: 'bg-blue-200 text-blue-700',
      };
    case 'add_variety':
      return {
        bg: 'border-purple-200 bg-purple-50',
        text: 'text-purple-900',
        icon: 'bg-purple-200 text-purple-700',
      };
    case 'progression':
      return {
        bg: 'border-teal-200 bg-teal-50',
        text: 'text-teal-900',
        icon: 'bg-teal-200 text-teal-700',
      };
    case 'rest_day':
      return {
        bg: 'border-yellow-200 bg-yellow-50',
        text: 'text-yellow-900',
        icon: 'bg-yellow-200 text-yellow-700',
      };
    default:
      return {
        bg: 'border-gray-200 bg-gray-50',
        text: 'text-gray-900',
        icon: 'bg-gray-200 text-gray-700',
      };
  }
}

/**
 * Get label for suggestion type
 */
function getSuggestionTypeLabel(type: string): string {
  switch (type) {
    case 'increase_volume':
      return 'Increase Volume';
    case 'decrease_volume':
      return 'Decrease Volume';
    case 'swap_exercise':
      return 'Swap Exercise';
    case 'add_variety':
      return 'Add Variety';
    case 'progression':
      return 'Progress Exercise';
    case 'rest_day':
      return 'Add Rest Day';
    default:
      return 'Suggestion';
  }
}
