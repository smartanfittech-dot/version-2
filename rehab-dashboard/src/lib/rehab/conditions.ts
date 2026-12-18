/**
 * The injury / condition an exercise in the catalogue treats.
 *
 * A fixed list rather than free text, so the library stays filterable and
 * consistent across physios. Deliberately in its own module with no imports,
 * like positions.ts: the form that offers these options runs in the browser,
 * and the catalogue that validates them is server-only, so neither can own
 * the list without dragging the other into the wrong bundle.
 */

export const CONDITIONS = [
  'acl',
  'meniscus_tear',
  'knee_osteoarthritis',
  'post_op_knee',
  'ankle_sprain',
  'rotator_cuff',
  'frozen_shoulder',
  'tennis_elbow',
  'hamstring_strain',
  'low_back_pain',
  'cervical_spondylosis',
  'plantar_heel_pain',
] as const;

export type Condition = (typeof CONDITIONS)[number];

export const CONDITION_LABELS: Record<Condition, string> = {
  acl: 'ACL',
  meniscus_tear: 'Meniscus tear',
  knee_osteoarthritis: 'Knee osteoarthritis',
  post_op_knee: 'Post-op knee (TKR)',
  ankle_sprain: 'Ankle sprain',
  rotator_cuff: 'Rotator cuff',
  frozen_shoulder: 'Frozen shoulder',
  tennis_elbow: 'Tennis elbow',
  hamstring_strain: 'Hamstring strain',
  low_back_pain: 'Low back pain',
  cervical_spondylosis: 'Cervical spondylosis',
  plantar_heel_pain: 'Plantar heel pain',
};

/**
 * The display label for a stored value: the fixed list's label for a known
 * slug, or the value itself for a custom condition typed by hand - there is
 * no slug for it to look a label up from, it IS the label. Empty (not yet
 * set) stays empty.
 */
export function conditionLabel(value: string): string {
  return (CONDITION_LABELS as Record<string, string>)[value] ?? value;
}
