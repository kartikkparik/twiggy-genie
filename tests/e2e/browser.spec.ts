import { test, expect } from '@playwright/test';

test.describe('browser smoke', () => {
  test('desktop: auth screen renders and signup shows OTP screen without console errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      // The app probes /api/auth/me on load for logged-out visitors; that
      // expected 401 is reported by the browser as a failed resource.
      if (/401 \(Unauthorized\)/.test(msg.text())) return;
      consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();

    // Switch to the signup view and submit a valid registration.
    await page.getByRole('button', { name: /sign up/i }).click();
    await page.locator('#signup-name').fill('Browser User');
    await page.locator('#signup-email').fill(`browser-${Date.now()}@example.com`);
    await page.locator('#signup-password').fill('password123');
    await page.locator('#signup-confirm').fill('password123');
    await page.getByRole('button', { name: /create account/i }).click();

    // Signup step one should move to the OTP verification screen.
    await expect(page.locator('#verify-code')).toBeVisible({ timeout: 10_000 });

    expect(consoleErrors).toEqual([]);
  });

  test('mobile 390px: login page renders', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
    await context.close();
  });
});
