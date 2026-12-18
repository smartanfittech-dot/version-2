/**
 * Smartan Rehab - Program templates
 *
 * A reusable blueprint: a named set of exercises grouped by difficulty, which
 * a physiotherapist builds once and applies to a patient's day.
 *
 * Unlike /rehab_programs, a template stores only exercise IDS and resolves the
 * names and images at read time. A template is a blueprint, not a record of
 * care: if a doctor renames an exercise or replaces its image, every template
 * using it should show the current version. A program is the opposite - it
 * keeps its own copy, because what a patient was actually given must not
 * change afterwards.
 */

import 'server-only';

import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { REHAB_WORKOUTS } from './workouts';

export const PROGRAM_TEMPLATES = 'program_templates';

export class TemplateError extends Error {}

export const CATEGORIES = ['beginner', 'intermediate', 'advanced'] as const;
export type TemplateCategory = (typeof CATEGORIES)[number];

export interface TemplateExercise {
  exerciseId: string;
  name: string;
  muscle: string;
  /** Standing, sitting or lying. */
  position: string;
  image: string;
  reps: number;
}

export interface ProgramTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  /** Resolved against the catalogue; ids whose exercise is gone are dropped. */
  exercises: TemplateExercise[];
  createdAt: string | null;
}

export interface TemplateDraft {
  name: string;
  category: TemplateCategory;
  exerciseIds: string[];
}

function clean(draft: TemplateDraft) {
  const name = draft.name.trim();
  if (!name) throw new TemplateError('Enter a template name.');

  const category = CATEGORIES.includes(draft.category) ? draft.category : 'beginner';

  // The same exercise twice in one template is never intended.
  const exerciseIds = [...new Set(draft.exerciseIds.map((id) => id.trim()).filter(Boolean))];

  return { template_name: name, category, exercise_ids: exerciseIds };
}

/**
 * Every template, with its exercises resolved.
 *
 * The catalogue is read once and joined in memory rather than per template.
 */
export async function listTemplates(): Promise<ProgramTemplate[]> {
  const [templates, catalogue] = await Promise.all([
    adminDb.collection(PROGRAM_TEMPLATES).get(),
    adminDb.collection(REHAB_WORKOUTS).get(),
  ]);

  const byId = new Map(
    catalogue.docs.map((doc) => {
      const d = doc.data();
      return [
        doc.id,
        {
          exerciseId: doc.id,
          name: String(d.exercise_name ?? doc.id),
          muscle: String(d.muscle_position ?? ''),
          position: String(d.position ?? ''),
          image: String(d.exercise_img ?? ''),
          reps: typeof d.reps === 'number' ? d.reps : 0,
        },
      ];
    })
  );

  return templates.docs
    .map((doc) => {
      const d = doc.data();
      const ids: string[] = Array.isArray(d.exercise_ids) ? d.exercise_ids.map(String) : [];
      const created = d.created_at as { toDate?: () => Date } | undefined;

      return {
        id: doc.id,
        name: String(d.template_name ?? ''),
        category: (CATEGORIES as readonly string[]).includes(d.category)
          ? (d.category as TemplateCategory)
          : 'beginner',
        // An exercise deleted from the catalogue simply drops out.
        exercises: ids.flatMap((id) => {
          const found = byId.get(id);
          return found ? [found] : [];
        }),
        createdAt: created?.toDate ? created.toDate().toISOString() : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createTemplate(draft: TemplateDraft, createdBy: string): Promise<string> {
  const ref = await adminDb.collection(PROGRAM_TEMPLATES).add({
    ...clean(draft),
    created_by: createdBy,
    created_at: Timestamp.now(),
  });

  return ref.id;
}

export async function updateTemplate(id: string, draft: TemplateDraft): Promise<void> {
  const ref = adminDb.collection(PROGRAM_TEMPLATES).doc(id);
  if (!(await ref.get()).exists) throw new TemplateError('That template no longer exists.');

  await ref.set({ ...clean(draft), updated_at: Timestamp.now() }, { merge: true });
}

export async function deleteTemplate(id: string): Promise<void> {
  const ref = adminDb.collection(PROGRAM_TEMPLATES).doc(id);
  if (!(await ref.get()).exists) throw new TemplateError('That template no longer exists.');
  await ref.delete();
}
