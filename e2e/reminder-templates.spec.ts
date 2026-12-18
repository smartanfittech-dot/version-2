import { test, expect } from '@playwright/test';

/**
 * Covers creating a Reminder program template: open the "Create template"
 * modal, name it, save, confirm the builder opens for it, then delete it so
 * re-runs stay clean. Uses the shared dev account seeded by
 * `npm run seed:users` (physio@smartan.com), override with
 * E2E_PHYSIO_EMAIL/E2E_PHYSIO_PASSWORD, against whatever Firebase project is
 * in .env - point that at a dev/staging project, never production, before
 * running this. That account needs "both" or "reminder" app_access to open
 * this page. Templates are a SHARED catalogue, not scoped to one physio - do
 * not point this at a real physio's account, since a failed run can leave a
 * stray template visible to everyone using Reminder.
 */

const PHYSIO_EMAIL = process.env.E2E_PHYSIO_EMAIL ?? 'physio@smartan.com';
const PHYSIO_PASSWORD = process.env.E2E_PHYSIO_PASSWORD ?? 'physio123';

test.describe('Reminder: create template', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/sign-in/physio');
    await page.locator('#email').fill(PHYSIO_EMAIL);
    await page.locator('#password').fill(PHYSIO_PASSWORD);
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15_000 });
  });

  test('creates a new template and opens its builder', async ({ page }) => {
    const templateName = `E2E Template ${Date.now()}`;

    await page.goto('/dashboard/physio/reminder/templates');
    await expect(page.getByRole('heading', { name: 'Program templates' })).toBeVisible();

    await page.getByRole('button', { name: 'Create template' }).click();
    await expect(page.getByRole('heading', { name: 'Create New Template' })).toBeVisible();

    await page.getByPlaceholder('e.g., ACL Phase 2').fill(templateName);
    // Level defaults to whichever category tab was selected; Beginner on a
    // fresh page load, which is fine for this test.
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    await expect(page.getByText(`${templateName} created. Add or remove exercises, then Save.`)).toBeVisible({
      timeout: 10_000,
    });

    // The new template's builder opens automatically - it renders the name
    // as an <h2>, while the same name also now appears as an <h3> on its
    // card in the grid below, so the two are told apart by heading level.
    await expect(page.getByRole('heading', { name: templateName, exact: true, level: 2 })).toBeVisible();
    // getByText matches case-insensitively by default, which also catches
    // card summaries like "Beginner • 0 Exercises" elsewhere on the page -
    // so this needs enough of the builder's own sentence to stay unique.
    await expect(page.getByText('0 exercises • click or drag')).toBeVisible();

    // Clean up: delete the card this test just created so re-runs start fresh.
    const cardHeading = page.getByRole('heading', { name: templateName, exact: true, level: 3 });
    const card = cardHeading.locator('xpath=ancestor::div[contains(@class, "rounded-xl")][1]');
    page.once('dialog', (dialog) => dialog.accept());
    await card.getByRole('button', { name: 'Delete template' }).click();
    await expect(cardHeading).toHaveCount(0, { timeout: 10_000 });
  });
});
