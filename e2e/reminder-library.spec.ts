import { test, expect } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Covers the Reminder exercise library (the "master list"): adding a new
 * exercise with an uploaded image, then removing it again so re-runs stay
 * clean. Uses the shared dev account seeded by `npm run seed:users`
 * (physio@smartan.com), override with E2E_PHYSIO_EMAIL/E2E_PHYSIO_PASSWORD,
 * against whatever Firebase project is in .env - point that at a dev/staging
 * project, never production, before running this. That account needs "both"
 * or "reminder" app_access to open this page. Do not point this at a real
 * physio's account - it writes real exercise-library data under it.
 */

const PHYSIO_EMAIL = process.env.E2E_PHYSIO_EMAIL ?? 'physio@smartan.com';
const PHYSIO_PASSWORD = process.env.E2E_PHYSIO_PASSWORD ?? 'physio123';

// A 1x1 red PNG, just big enough to pass the upload's content-type check.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test.describe('Reminder: exercise library (master list)', () => {
  let imagePath: string;

  test.beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'e2e-exercise-'));
    imagePath = join(dir, 'exercise.png');
    writeFileSync(imagePath, Buffer.from(PNG_BASE64, 'base64'));
  });

  test.beforeEach(async ({ page }) => {
    await page.goto('/sign-in/physio');
    await page.locator('#email').fill(PHYSIO_EMAIL);
    await page.locator('#password').fill(PHYSIO_PASSWORD);
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15_000 });
  });

  test('uploads an image and adds a new exercise to the master list', async ({ page }) => {
    const exerciseName = `E2E Exercise ${Date.now()}`;

    await page.goto('/dashboard/physio/reminder/library');
    await expect(page.getByRole('heading', { name: 'Exercise library' })).toBeVisible();

    // The page header's own "Add exercise" button opens the modal; the
    // modal's submit button is named the same way, so it is addressed by
    // DOM order ( .last() ) once the modal is open.
    await page.getByRole('button', { name: 'Add exercise', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Add Exercise' })).toBeVisible();

    await page.getByPlaceholder('e.g. Straight Leg Raise').fill(exerciseName);
    await page.getByPlaceholder('e.g. Low back pain').fill('E2E condition');
    await page.getByPlaceholder('e.g. Knee').fill('Knee');

    // Upload: the visible control is a styled <label>; the real <input
    // type="file"> underneath is what Playwright needs.
    await page
      .locator('input[type="file"][accept*="image/jpeg"]')
      .setInputFiles(imagePath);
    await expect(page.getByText('Uploading…')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText('Replace image')).toBeVisible();

    const submit = page.getByRole('button', { name: 'Add exercise', exact: true }).last();
    await expect(submit).toBeEnabled();
    await submit.click();

    await expect(page.getByText(`${exerciseName} added.`)).toBeVisible({ timeout: 10_000 });

    // Confirm it actually landed in the table, with the uploaded image.
    const row = page.getByRole('row', { name: new RegExp(exerciseName) });
    await expect(row).toBeVisible();
    await expect(row.locator('img')).toHaveAttribute('src', /firebasestorage\.googleapis\.com/);

    // Clean up: delete what this test just added so re-runs start fresh.
    page.once('dialog', (dialog) => dialog.accept());
    await row.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('row', { name: new RegExp(exerciseName) })).toHaveCount(0, {
      timeout: 10_000,
    });
  });
});
