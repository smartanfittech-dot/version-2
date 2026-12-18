import { test, expect } from '@playwright/test';

/**
 * Covers the physio's whole "Reminder" flow: sign in, open a patient from the
 * Reminder roster, assign an exercise, and confirm it lands on the assigned
 * program. Uses the shared dev account seeded by `npm run seed:users`
 * (physio@smartan.com), override with E2E_PHYSIO_EMAIL/E2E_PHYSIO_PASSWORD,
 * against whatever Firebase project is in .env — point that at a dev/staging
 * project, never production, before running this. That account needs "both"
 * app_access (full + Reminder) and an approved Reminder patient
 * (scripts/seed-e2e-patient.mjs). Do not point this at a real physio's
 * account - it assigns a real exercise program under it.
 */

const PHYSIO_EMAIL = process.env.E2E_PHYSIO_EMAIL ?? 'physio@smartan.com';
const PHYSIO_PASSWORD = process.env.E2E_PHYSIO_PASSWORD ?? 'physio123';

test.describe('Reminder: assign exercises', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/sign-in/physio');
    await page.locator('#email').fill(PHYSIO_EMAIL);
    await page.locator('#password').fill(PHYSIO_PASSWORD);
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15_000 });
  });

  test('assigns an exercise to the first patient in the roster', async ({ page }) => {
    await page.goto('/dashboard/physio/reminder');
    await expect(page.getByText('Loading…')).toHaveCount(0, { timeout: 15_000 });

    const assignLink = page.getByRole('link', { name: 'Assign exercises' }).first();
    const hasPatient = await assignLink.count().then((n) => n > 0);
    test.skip(!hasPatient, 'No patient in this physio\'s Reminder roster — add one first.');

    await assignLink.click();
    await page.waitForURL(/\/dashboard\/physio\/reminder\/[^/]+$/);

    // The exercise library is the only <ul> on this page.
    const firstExercise = page.locator('ul > li > button').first();
    await expect(firstExercise).toBeVisible();
    const exerciseName = await firstExercise.locator('span').first().innerText();
    await firstExercise.click();

    // Marked as added: the row's trailing icon swaps from Plus to X.
    await expect(page.getByText('Exercises to assign (1)')).toBeVisible();

    // Start date defaults to today once the client hydrates; default session
    // (morning) and all seven weekdays are pre-selected, so the form is
    // already valid to submit.
    const submit = page.getByRole('button', { name: /Assign to patient/ });
    await expect(submit).toBeEnabled();
    await submit.click();

    await expect(page.getByText(/^Assigned \d+/)).toBeVisible({ timeout: 10_000 });

    // The newly assigned exercise should now show up under "Assigned program".
    await expect(page.getByText('Assigned program')).toBeVisible();
    await expect(page.getByRole('button', { name: `Remove ${exerciseName}` }).first()).toBeVisible();
  });
});
