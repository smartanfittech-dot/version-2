import { ProgramTemplatesView } from '@/components/dashboard/views/programTemplates';
import { requireRoleAnd } from '@/lib/data/scope';
import { listWorkouts } from '@/lib/rehab/workouts';
import { listTemplates } from '@/lib/rehab/templates';
import {
  createTemplateAction,
  deleteTemplateAction,
  updateTemplateAction,
} from '@/app/dashboard/template-actions';

export default async function Page() {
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
