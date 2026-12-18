/**
 * How the patient is positioned while performing an exercise.
 *
 * Deliberately in its own module with no imports: the form that offers these
 * options runs in the browser, and the catalogue that validates them is
 * server-only, so neither can own the list without dragging the other into the
 * wrong bundle.
 */

export const POSITIONS = ['standing', 'sitting', 'lying'] as const;

export type Position = (typeof POSITIONS)[number];

/** Title-cased for display; empty stays empty. */
export function positionLabel(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : '';
}
