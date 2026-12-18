'use server';

/**
 * Server actions for program templates.
 *
 * Physiotherapists build the templates they prescribe from; doctors may also
 * manage them. The role is re-checked here because a server action is
 * reachable on its own.
 */

import { revalidatePath } from 'next/cache';
import { requireReminderEditor } from '@/lib/physios/access';
import {
  createTemplate,
  deleteTemplate,
  updateTemplate,
  TemplateError,
  type TemplateDraft,
} from '@/lib/phase1/templates';

export interface TemplateActionState {
  ok: boolean;
  message: string;
  /** The new template's id, after a create - so the page can open it. */
  id?: string;
}

function revalidateTemplates() {
  revalidatePath('/dashboard/physio/reminder', 'layout');
}

function toState(error: unknown, fallback: string): TemplateActionState {
  if (error instanceof TemplateError) return { ok: false, message: error.message };
  console.error(`[templates] ${fallback}`, error);
  return { ok: false, message: fallback };
}

export async function createTemplateAction(draft: TemplateDraft): Promise<TemplateActionState> {
  const user = await requireReminderEditor();

  try {
    const id = await createTemplate(draft, user.uid);
    revalidateTemplates();
    return { ok: true, message: `${draft.name.trim()} created. Add or remove exercises, then Save.`, id };
  } catch (error) {
    return toState(error, 'Could not create that protocol. Please try again.');
  }
}

export async function updateTemplateAction(
  id: string,
  draft: TemplateDraft
): Promise<TemplateActionState> {
  await requireReminderEditor();

  try {
    await updateTemplate(id, draft);
    revalidateTemplates();
    return { ok: true, message: 'Protocol saved.' };
  } catch (error) {
    return toState(error, 'Could not save that protocol. Please try again.');
  }
}

export async function deleteTemplateAction(id: string): Promise<TemplateActionState> {
  await requireReminderEditor();

  try {
    await deleteTemplate(id);
    revalidateTemplates();
    return { ok: true, message: 'Protocol removed.' };
  } catch (error) {
    return toState(error, 'Could not remove that protocol. Please try again.');
  }
}
