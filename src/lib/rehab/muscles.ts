/**
 * The muscle groups an exercise in the catalogue targets.
 *
 * A fixed list rather than free text, so the library stays filterable and
 * consistent across physios. Deliberately in its own module with no imports,
 * like positions.ts and conditions.ts: the form that offers these options
 * runs in the browser, and the catalogue that validates them is server-only,
 * so neither can own the list without dragging the other into the wrong
 * bundle.
 */

export const MUSCLES = [
  'neck',
  'traps',
  'shoulder',
  'chest',
  'biceps',
  'triceps',
  'forearm',
  'hands',
  'upper_back',
  'abs',
  'obliques',
  'lower_back',
  'gluteal',
  'adductors',
  'quadriceps',
  'hamstring',
  'knees',
  'calves',
  'tibialis',
  'ankles',
  'feet',
] as const;

export type Muscle = (typeof MUSCLES)[number];

export const MUSCLE_LABELS: Record<Muscle, string> = {
  neck: 'Neck',
  traps: 'Traps',
  shoulder: 'Shoulder',
  chest: 'Chest',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearm: 'Forearm',
  hands: 'Hands',
  upper_back: 'Upper back',
  abs: 'Abs',
  obliques: 'Obliques',
  lower_back: 'Lower back',
  gluteal: 'Gluteal',
  adductors: 'Adductors',
  quadriceps: 'Quadriceps',
  hamstring: 'Hamstring',
  knees: 'Knees',
  calves: 'Calves',
  tibialis: 'Tibialis',
  ankles: 'Ankles',
  feet: 'Feet',
};

/**
 * The display label for a stored value: the fixed list's label for a known
 * slug, or the value itself for anything stored before this was a dropdown.
 * Empty (not yet set) stays empty.
 */
export function muscleLabel(value: string): string {
  return (MUSCLE_LABELS as Record<string, string>)[value] ?? value;
}
