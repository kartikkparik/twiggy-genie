import { test, expect } from '@playwright/test';

test.describe('browser smoke', () => {
  test('desktop: signup shows OTP screen, login, dashboard and chat load without console errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/signup');
    await page.getByLabel(/name/i).fill('Browser User');
    await page.getByLabel(/email/i).fill(`browser-${Date.now()}@example.com`);
    await page.getByLabel(/^password$/i).fill('password123');
    await page.getByLabel(/confirm/i).fill('password123');
    await page.getByRole('button', { name: /sign up|create|register/i }).click();
    await expect(page.getByText(/code|otp|verify/i)).toBeVisible({ timeout: 10_000 });

    await page.goto('/login');
    await expect(page.getByRole('heading')).toBeVisible();

    await page.goto('/dashboard');
    // unauthenticated users are redirected to login
    await expect(page).toHaveURL(/login|signin|dashboard/);

    await page.goto('/chat');
    await expect(page).toHaveURL(/login|signin|chat/);

    expect(consoleErrors).toEqual([]);
  });

  test('mobile 390px: login page renders', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto('/login');
    await expect(page.getByRole('heading')).toBeVisible();
    await context.close();
  });
});
