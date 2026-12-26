import { test, expect } from '@playwright/test';

const BASE = 'http://localhost:3010';

function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

async function readOtp(page: any, email: string): Promise<string> {
  // Test-only endpoint, gated to E2E_TEST_MODE; never enabled in real production.
  for (let i = 0; i < 20; i++) {
    const res = await page.request.get(`/api/test/otp?email=${encodeURIComponent(email)}`);
    if (res.ok()) {
      const data = await res.json();
      if (data.code) return data.code;
    }
    await page.waitForTimeout(250);
  }
  throw new Error(`No OTP for ${email}`);
}

async function signupAndVerify(page: any, email: string) {
  await page.goto('/');
  await page.getByRole('button', { name: /sign up/i }).click();
  await page.locator('#signup-name').fill('Browser User');
  await page.locator('#signup-email').fill(email);
  await page.locator('#signup-password').fill('password123');
  await page.locator('#signup-confirm').fill('password123');
  await page.getByRole('button', { name: /create account/i }).click();
  await expect(page.locator('#verify-code')).toBeVisible({ timeout: 10_000 });
  const code = await readOtp(page, email);
  await page.locator('#verify-code').fill(code);
  await page.getByRole('button', { name: /verify email/i }).click();
  await expect(page.getByText(/what are we craving/i)).toBeVisible({ timeout: 15_000 });
}

async function login(page: any, email: string, password = 'password123') {
  await page.goto('/');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: /log in/i }).click();
  await expect(page.getByText(/what are we craving/i)).toBeVisible({ timeout: 15_000 });
}

test.describe('browser E2E (real UI + real backend)', () => {
  test('1. signup page renders', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
    await page.getByRole('button', { name: /sign up/i }).click();
    await expect(page.locator('#signup-name')).toBeVisible();
  });

  test('2. email verification: invalid OTP rejected', async ({ page }) => {
    const email = uniqueEmail('invotp');
    await page.goto('/');
    await page.getByRole('button', { name: /sign up/i }).click();
    await page.locator('#signup-name').fill('Browser User');
    await page.locator('#signup-email').fill(email);
    await page.locator('#signup-password').fill('password123');
    await page.locator('#signup-confirm').fill('password123');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page.locator('#verify-code')).toBeVisible({ timeout: 10_000 });
    await page.locator('#verify-code').fill('000000');
    await page.getByRole('button', { name: /verify email/i }).click();
    await expect(page.locator('.auth-error')).toBeVisible({ timeout: 10_000 });
  });

  test('3. email verification: expired OTP rejected', async ({ page }) => {
    const email = uniqueEmail('exphotpx');
    await page.goto('/');
    await page.getByRole('button', { name: /sign up/i }).click();
    await page.locator('#signup-name').fill('Browser User');
    await page.locator('#signup-email').fill(email);
    await page.locator('#signup-password').fill('password123');
    await page.locator('#signup-confirm').fill('password123');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page.locator('#verify-code')).toBeVisible({ timeout: 10_000 });
    const code = await readOtp(page, email);
    await page.request.post(`/api/test/expire-otp?email=${encodeURIComponent(email)}`);
    await page.locator('#verify-code').fill(code);
    await page.getByRole('button', { name: /verify email/i }).click();
    await expect(page.locator('.auth-error')).toBeVisible({ timeout: 10_000 });
  });

  test('4. successful verification logs in', async ({ page }) => {
    const email = uniqueEmail('okverify');
    await signupAndVerify(page, email);
    await expect(page.getByText(/what are we craving/i)).toBeVisible();
  });

  test('5. login works', async ({ page }) => {
    const email = uniqueEmail('login');
    await signupAndVerify(page, email);
    // logout then login
    await page.getByRole('button', { name: /log out/i }).click();
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible({ timeout: 10_000 });
    await login(page, email);
  });

  test('6. invalid credentials rejected', async ({ page }) => {
    await page.goto('/');
    await page.locator('#login-email').fill('nobody@example.com');
    await page.locator('#login-password').fill('wrongpassword');
    await page.getByRole('button', { name: /log in/i }).click();
    await expect(page.locator('.auth-error')).toBeVisible({ timeout: 10_000 });
  });

  test('7. logout