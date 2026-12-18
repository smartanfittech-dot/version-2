'use client';

/**
 * The exercises picked to send or to plan, each with its reps or hold. Kept in
 * a ref as well as state, so a Send pressed right after a change reads that change.
 */

import { useRef, useState } from 'react';
import type { Day0Exercise } from '@/lib/assessments/schema';
import { doseLabel, type Picked } from './ExercisePick';
import type { CatalogueExercise } from './GeneralAssessmentPicker';

export function useDay0Picks() {
  const [picks, setState] = useState<Picked[]>([]);
  const ref = useRef(picks);

  const setPicks = (next: Picked[]) => {
    ref.current = next;
    setState(next);
  };

  const toggle = (ex: CatalogueExercise) =>
    setPicks(
      ref.current.some((e) => e.exerciseId === ex.exerciseId)
        ? ref.current.filter((e) => e.exerciseId !== ex.exerciseId)
        : [
            ...ref.current,
            { exerciseId: ex.exerciseId, name: ex.name, muscle: ex.muscle, position: ex.position, image: ex.image, sets: 1, reps: 10, useReps: true, useTime: false },
          ]
    );

  const setDose = (id: string, dose: Partial<Picked>) =>
    setPicks(ref.current.map((e) => (e.exerciseId === id ? { ...e, ...dose } : e)));

  return { picks, ref, setPicks, toggle, setDose };
}

/** Sent, and taken off the picks since: the next Send takes them off the patient's app. */
export function removedOf(picks: Day0Exercise[], sent: Day0Exercise[]): Day0Exercise[] {
  return sent.filter((s) => !picks.some((p) => p.exerciseId === s.exerciseId));
}

/** "2 picked · 1 removed · not sent yet" - null when there is nothing to send. */
export function notSentText(unsent: Day0Exercise[], removed: Day0Exercise[]): string | null {
  const parts = [unsent.length && `${unsent.length} picked`, removed.length && `${removed.length} removed`].filter(Boolean);
  return parts.length ? `${parts.join(' · ')} · not sent yet` : null;
}

/** Picked, or changed, since they were last sent - the patient won't see these until the next Send. */
export function unsentOf(picks: Day0Exercise[], sent: Day0Exercise[]): Day0Exercise[] {
  const sentAs = new Map(sent.map((u) => [u.exerciseId, doseLabel(u)]));
  return picks.filter((e) => sentAs.get(e.exerciseId) !== doseLabel(e));
}
