import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

/**
 * Covers the physio accepting a pending join request from the main
 * dashboard's "Join requests" page. A join request can only be created by
 * the mobile app or a phone-verified web flow in real life, so this seeds
 * one directly via scripts/seed-e2e-join-request.mjs (the same admin-SDK
 * test double the scripts/ folder already uses for e2e/reminder.spec.ts),
 * against the shared dev account (physio@smartan.com) seeded by
 * `npm run seed:users` (override with E2E_PHYSIO_EMAIL/E2E_PHYSIO_PASSWORD).
 * Point .env at a dev/staging Firebase project, never production, before
 * running this. That account needs "full" or "both" app_access to open this
 * page. Do not point this at a real physio's account - it writes and deletes
 * real Firestore/Auth data under whatever email you give it.
 */

const PHYSIO_EMAIL = process.env.E2E_PHYSIO_EMAIL ?? 'physio@smartan.com';
const PHYSIO_PASSWORD = process.env.E2E_PHYSIO_PASSWORD ?? 'physio123';
const TEST_PATIENT_NAME = 'E2E Join Request Patient';

function runSeedScript(...args: string[]) {
  execFileSync('node', ['scripts/seed-e2e-join-request.mjs', ...args, '--commit'], {
    cwd: process.cwd(),
    stdio: 'inherit',
  });
}

test.describe('Reminder: join requests', () => {
  test.beforeAll(() => {
    runSeedScript(PHYSIO_EMAIL);
  });

  test.afterAll(() => {
    // Deletes the whole test patient, whatever status the request ended in.
    runSeedScript('--cleanup');
  });

  test.beforeEach(async ({ page }) => {
    await page.goto('/sign-in/physio');
    await page.locator('#email').fill(PHYSIO_EMAIL);
    await page.locator('#password').fill(PHYSIO_PASSWORD);
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15_000 });
  });

  test('accepts a pending join request', async ({ page }) => {
    await page.goto('/dashboard/physio/join-requests');
    await expect(page.getByRole('heading', { name: 'Join requests' })).toBeVisible();

    const row = page.locator('li', { hasText: TEST_PATIENT_NAME });
    await expect(row).toBeVisible({ timeout: 15_000 });

    await row.getByRole('button', { name: 'Accept' }).click();

    await expect(page.getByText(`${TEST_PATIENT_NAME} is now one of your patients.`)).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.locator('li', { hasText: TEST_PATIENT_NAME })).toHaveCount(0);
  });
});
