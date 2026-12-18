import { ProgramTemplatesView } from '@/components/phase1/programTemplates';
import { requireRoleAnd } from '@/lib/data/scope';
import { requireReminderEditor } from '@/lib/physios/access';
import { listWorkouts } from '@/lib/phase1/workouts';
import { listTemplates } from '@/lib/phase1/templates';
import {
  createTemplateAction,
  deleteTemplateAction,
  updateTemplateAction,
} from '@/app/dashboard/physio/reminder/template-actions';

export default async function Page() {
  // Only for a physio the admin gave Reminder.
  await requireReminderEditor();
  const [, [templates, catalogue]] = await requireRoleAnd(['doctor', 'physio'], () =>
    Promise.all([listTemplates(), listWorkouts()])
  );

  // Templates are shared, and the builder shows the whole exercise catalogue.

  return (
    <ProgramTemplatesView
      templates={templates}
      catalogue={catalogue}
      manage={{
        create: createTemplateAction,
        update: updateTemplateAction,
        remove: deleteTemplateAction,
      }}
    />
  );
}
