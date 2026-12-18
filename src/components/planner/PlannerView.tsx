/**
 * Planner View
 *
 * Visual program planner with patient selection and exercise library.
 */

'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { VisualProgramPlanner } from './VisualProgramPlanner';
import type { ExerciseCardData } from './ExerciseCard';
import type { ProgramSuggestion } from '@/types/planner';
import { Search, Users } from '@/components/icons';

interface Patient {
  id: string;
  name: string;
}

interface PlannerViewProps {
  physioId: string;
  patient: Patient | null;
  exercises: any[];
  initialSuggestions?: ProgramSuggestion[];
}

export default function PlannerView({ physioId, patient: initialPatient, exercises, initialSuggestions = [] }: PlannerViewProps) {
  const router = useRouter();
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(initialPatient);
  const [suggestions, setSuggestions] = useState<ProgramSuggestion[]>(initialSuggestions);
  const [showPatientSelector, setShowPatientSelector] = useState(!initialPatient);

  // Transform exercises to ExerciseCardData format
  const exerciseCards: ExerciseCardData[] = exercises.map((ex) => ({
    id: ex.exerciseId || ex.id,
    name: ex.name || 'Untitled Exercise',
    thumbnail_url: ex.image,
    muscle_groups: ex.muscle ? [ex.muscle] : [],
    difficulty: 'intermediate' as const,
    default_sets: ex.sets || 3,
    default_reps: ex.reps || 10,
    tags: [ex.position || ''].filter(Boolean),
    last_used_at: ex.updated_at?.toDate?.(),
  }));

  const handleSelectPatient = (patient: Patient) => {
    setSelectedPatient(patient);
    setShowPatientSelector(false);
    router.push(`/dashboard/physio/planner?patientId=${patient.id}`);
  };

  const handleSaveProgram = async (weekProgram: any[]) => {
    // TODO: Call server action to save program
    console.log('Saving program:', weekProgram);
  };

  const handleSaveTemplate = async (templateName: string, weekProgram: any[]) => {
    // TODO: Call server action to save template
    console.log('Saving template:', { templateName, weekProgram });
  };

  const handleNotifyPatient = async (weekProgram: any[], message?: string) => {
    if (!selectedPatient) return;
    // TODO: Call server action to notify patient
    console.log('Notifying patient:', { weekProgram, message });
  };

  const handleAcceptSuggestion = (suggestion: ProgramSuggestion) => {
    // TODO: Apply suggestion to program
    console.log('Accepting suggestion:', suggestion);
    setSuggestions((prev) => prev.filter((s) => s.id !== suggestion.id));
  };

  const handleDismissSuggestion = (suggestionId: string) => {
    setSuggestions((prev) => prev.filter((s) => s.id !== suggestionId));
  };

  if (showPatientSelector || !selectedPatient) {
    return (
      <div className="space-y-6">
        {/* Page Header */}
        <div className="-mx-4 -mt-6 mb-6 border-b border-sr-line bg-white px-4 py-4 sm:-mx-6 sm:px-6">
          <div>
            <h1 className="text-2xl font-bold text-sr-ink">Program Planner</h1>
            <p className="mt-1 text-sm text-sr-muted">Select a patient to create their weekly program</p>
          </div>
        </div>

        {/* Patient Selector */}
        <div className="rounded-lg border border-sr-line bg-white p-8">
          <div className="mx-auto max-w-md">
            <div className="mb-6 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-sr-shelf">
                <Users size={32} className="text-sr-muted" />
              </div>
              <h2 className="text-lg font-semibold text-sr-ink">Select Patient</h2>
              <p className="mt-1 text-sm text-sr-muted">
                Choose a patient to create or edit their exercise program
              </p>
            </div>

            <div className="relative">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-sr-muted"
              />
              <input
                type="text"
                placeholder="Search patients..."
                className="w-full rounded-lg border border-sr-line bg-white py-2 pl-9 pr-3 text-sm text-sr-ink placeholder-sr-muted focus:border-sr-primary focus:outline-none focus:ring-1 focus:ring-sr-primary"
              />
            </div>

            <div className="mt-4 text-center">
              <p className="text-sm text-sr-muted">
                Patient selection will be integrated with your patient list
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-sr-page" style={{ top: '0', left: '0', right: '0', bottom: '0' }}>
      <VisualProgramPlanner
        patientId={selectedPatient.id}
        patientName={selectedPatient.name}
        exercises={exerciseCards}
        suggestions={suggestions}
        onSave={handleSaveProgram}
        onSaveTemplate={handleSaveTemplate}
        onNotifyPatient={handleNotifyPatient}
        onAcceptSuggestion={handleAcceptSuggestion}
        onDismissSuggestion={handleDismissSuggestion}
      />
    </div>
  );
}
