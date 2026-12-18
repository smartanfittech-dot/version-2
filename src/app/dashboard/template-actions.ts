'use server';

/**
 * Server actions for program templates.
 *
 * Physiotherapists build the templates they prescribe from; doctors may also
 * manage them. The role is re-checked here because a server action is
 * reachable on its own.
 */

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/data/scope';
import {
  createTemplate,
  deleteTemplate,
  updateTemplate,
  TemplateError,
  type TemplateDraft,
} from '@/lib/rehab/templates';

export interface TemplateActionState {
  ok: boolean;
  message: string;
}

function revalidateTemplates() {
  revalidatePath('/dashboard/physio/templates');
  revalidatePath('/dashboard/admin/templates');
}

function toState(error: unknown, fallback: string): TemplateActionState {
  if (error instanceof TemplateError) return { ok: false, message: error.message };
  console.error(`[templates] ${fallback}`, error);
  return { ok: false, message: fallback };
}

export async function createTemplateAction(draft: TemplateDraft): Promise<TemplateActionState> {
  const user = await requireRole('doctor', 'physio');

  try {
    await createTemplate(draft, user.uid);
    revalidateTemplates();
    return { ok: true, message: `${draft.name.trim()} created.` };
  } catch (error) {
    return toState(error, 'Could not create that template. Please try again.');
  }
}

export async function updateTemplateAction(
  id: string,
  draft: TemplateDraft
): Promise<TemplateActionState> {
  await requireRole('doctor', 'physio');

  try {
    await updateTemplate(id, draft);
    revalidateTemplates();
    return { ok: true, message: 'Template saved.' };
  } catch (error) {
    return toState(error, 'Could not save that template. Please try again.');
  }
}

export async function deleteTemplateAction(id: string): Promise<TemplateActionState> {
  await requireRole('doctor', 'physio');

  try {
    await deleteTemplate(id);
    revalidateTemplates();
    return { ok: true, message: 'Template removed.' };
  } catch (error) {
    return toState(error, 'Could not remove that template. Please try again.');
  }
}
