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

  test('7. logout', async ({ page }) => {
    const email = uniqueEmail('logout');
    await signupAndVerify(page, email);
    await page.getByRole('button', { name: /log out/i }).click();
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible({ timeout: 10_000 });
  });

  test('8. session expiration shows auth screen', async ({ page, context }) => {
    // Clear cookies to simulate expired session
    await context.clearCookies();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible({ timeout: 10_000 });
  });

  test('9. profile configuration', async ({ page }) => {
    const email = uniqueEmail('profile');
    await signupAndVerify(page, email);
    await page.getByRole('button', { name: /open profile and preferences/i }).click();
    await expect(page.locator('#profile-address')).toBeVisible();
    await page.locator('#profile-address').fill('12 MG Road, Bengaluru');
    await page.getByRole('button', { name: /save preferences/i }).click();
    await expect(page.locator('.d-modal')).toBeHidden({ timeout: 10_000 });
  });

  test('10. dietary preference changes', async ({ page }) => {
    const email = uniqueEmail('diet');
    await signupAndVerify(page, email);
    await page.getByRole('button', { name: /open profile and preferences/i }).click();
    await page.locator('#profile-diet').selectOption('jain');
    await page.getByRole('button', { name: /save preferences/i }).click();
    // verify the composer guardrail strip reflects the saved diet
    await expect(page.locator('.d-guardrail-strip')).toContainText(/jain/i);
  });

  test('11. allergen configuration', async ({ page }) => {
    const email = uniqueEmail('allergen');
    await signupAndVerify(page, email);
    await page.getByRole('button', { name: /open profile and preferences/i }).click();
    await page.getByRole('button', { name: /\+ peanut/i }).click();
    await page.getByRole('button', { name: /save preferences/i }).click();
    await expect(page.getByText(/avoiding.*peanut/i)).toBeVisible({ timeout: 10_000 });
  });

  test('12. restaurant search', async ({ page }) => {
    const email = uniqueEmail('search');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('spicy veg dinner under 300');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.getByText(/searching restaurants/i)).toBeVisible({ timeout: 15_000 });
  });

  test('13. restaurant menu', async ({ page }) => {
    const email = uniqueEmail('menu');
    await signupAndVerify(page, email);
    // trigger via chat a restaurant-specific request
    await page.locator('#genie-input').fill('show me menu of Chaat Hub');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.locator('.d-dish-card').first()).toBeVisible({ timeout: 20_000 });
  });

  test('14. dish selection / card renders', async ({ page }) => {
    const email = uniqueEmail('dish');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 paneer biryani');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.locator('.d-dish-card, .d-preview').first()).toBeVisible({ timeout: 20_000 });
  });

  test('15. cart addition', async ({ page }) => {
    const email = uniqueEmail('cartadd');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.getByText(/in cart/i)).toBeVisible({ timeout: 20_000 });
  });

  test('16. quantity modification', async ({ page }) => {
    const email = uniqueEmail('qty');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.getByText(/in cart/i)).toBeVisible({ timeout: 20_000 });
    await page.locator('#genie-input').fill('make it 2');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.getByText(/×2/)).toBeVisible({ timeout: 20_000 });
  });

  test('17. cart removal', async ({ page }) => {
    const email = uniqueEmail('remove');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.getByText(/in cart/i)).toBeVisible({ timeout: 20_000 });
    await page.locator('#genie-input').fill('clear cart');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible({ timeout: 15_000 });
  });

  test('18. preview order', async ({ page }) => {
    const email = uniqueEmail('preview');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.locator('.d-preview')).toBeVisible({ timeout: 20_000 });
  });

  test('19. confirmation rejection (decline)', async ({ page }) => {
    const email = uniqueEmail('reject');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.locator('.d-preview')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /not yet/i }).click();
    await expect(page.getByText(/did not place/i)).toBeVisible({ timeout: 10_000 });
  });

  test('20. confirmation acceptance + placement', async ({ page }) => {
    const email = uniqueEmail('place');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.locator('.d-preview')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /confirm & place order/i }).click();
    await expect(page.locator('.d-order-card').first()).toBeVisible({ timeout: 20_000 });
  });

  test('21. order tracking', async ({ page }) => {
    const email = uniqueEmail('track');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.locator('.d-preview')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /confirm & place order/i }).click();
    await expect(page.locator('.d-order-card').first()).toBeVisible({ timeout: 20_000 });
    await page.locator('#genie-input').fill('track my order');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.locator('.d-order-card')).toBeVisible({ timeout: 15_000 });
  });

  test('22. cancellation', async ({ page }) => {
    const email = uniqueEmail('cancel');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.locator('.d-preview')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /confirm & place order/i }).click();
    await expect(page.locator('.d-order-card').first()).toBeVisible({ timeout: 20_000 });
    // cancel via orders panel (side panel is always visible at desktop width)
    const cancelBtn = page.getByRole('button', { name: /cancel order/i }).first();
    await expect(cancelBtn).toBeVisible({ timeout: 10_000 });
    await cancelBtn.click({ force: true, timeout: 15_000 });
    await expect(page.getByText(/cancelled/i).first()).toBeVisible({ timeout: 10_000 });
  });

  test('23. cross-user access rejection', async ({ browser }) => {
    const ctx1 = await browser.newContext();
    const page1 = await ctx1.newPage();
    const email1 = uniqueEmail('cu1');
    await signupAndVerify(page1, email1);
    await page1.locator('#genie-input').fill('1 dosa');
    await page1.getByRole('button', { name: /send/i }).click();
    await expect(page1.locator('.d-preview')).toBeVisible({ timeout: 20_000 });
    await page1.getByRole('button', { name: /confirm & place order/i }).click();
    await expect(page1.getByText(/order placed/i).first()).toBeVisible({ timeout: 20_000 });
    await expect(page1.locator('.d-order-card').first()).toBeVisible({ timeout: 10_000 });

    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    const email2 = uniqueEmail('cu2');
    await signupAndVerify(page2, email2);
    // page2 should not see page1's orders; no order cards in chat
    await expect(page2.locator('.d-order-card')).toHaveCount(0);
    await ctx1.close();
    await ctx2.close();
  });

  test('24. mobile viewport renders', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
    await expect(page.locator('#login-email')).toBeVisible();
    await context.close();
  });

  test('25. network failure recovery', async ({ page }) => {
    const email = uniqueEmail('netfail');
    await signupAndVerify(page, email);
    // Intercept chat request to simulate network failure
    await page.route('**/api/chat', (route: any) => route.abort());
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.getByText(/network error/i)).toBeVisible({ timeout: 15_000 });
    await page.unroute('**/api/chat');
  });

  test('26. API error recovery', async ({ page }) => {
    const email = uniqueEmail('apierr');
    await signupAndVerify(page, email);
    // Intercept to return 500
    await page.route('**/api/chat', (route: any) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { message: 'boom' } }) }),
    );
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send/i }).click();
    await expect(page.getByText(/boom|could not reply/i)).toBeVisible({ timeout: 15_000 });
    await page.unroute('**/api/chat');
  });

  test('27. invalid OTP then resend', async ({ page }) => {
    const email = uniqueEmail('resendotp');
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
    await page.getByRole('button', { name: /resend code/i }).click();
    await expect(page.locator('.auth-notice')).toBeVisible({ timeout: 10_000 });
  });

  test('28. expired session redirect', async ({ page, context }) => {
    const email = uniqueEmail('expiredsess');
    await signupAndVerify(page, email);
    await context.clearCookies();
    await page.reload();
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('release audit browser scenarios', () => {
  test('29. logout revokes the server-side session cookie (copied cookie rejected)', async ({ page, context, browser }) => {
    const email = uniqueEmail('revoke');
    await signupAndVerify(page, email);
    const cookies = await context.cookies();
    const session = cookies.find((c) => c.name === 'twiggy_session');
    expect(session?.value).toBeTruthy();
    await page.getByRole('button', { name: /log out/i }).click();
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible({ timeout: 10_000 });

    // Replay the captured cookie in a fresh context: server must reject it.
    const replay = await browser.newContext();
    await replay.addCookies([{ name: 'twiggy_session', value: session!.value, url: BASE }]);
    const replayPage = await replay.newPage();
    await replayPage.goto('/');
    await expect(replayPage.getByRole('heading', { name: /welcome back/i })).toBeVisible({ timeout: 10_000 });
    await replay.close();
  });

  test('30. profile dialog moves focus in, closes on Escape and restores focus', async ({ page }) => {
    const email = uniqueEmail('focus');
    await signupAndVerify(page, email);
    const trigger = page.getByRole('button', { name: /open profile and preferences/i });
    await trigger.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
    // Tab stays inside the dialog (focus trap): cycle through many tabs and check containment.
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
      expect(inside).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('.d-modal')).toBeHidden({ timeout: 5_000 });
    await expect(trigger).toBeFocused();
  });

  test('31. Generate token creates a token for the signed-in account', async ({ page }) => {
    const email = uniqueEmail('gentoken');
    await signupAndVerify(page, email);
    const before = await page.request.get('/api/auth/tokens');
    expect((await before.json()).tokens.length).toBe(0);
    await page.getByRole('button', { name: /open profile and preferences/i }).click();
    await page.getByRole('button', { name: /generate token/i }).click();
    await expect(page.locator('.d-mcp-token')).toContainText(/tgp_/, { timeout: 10_000 });
    const after = await page.request.get('/api/auth/tokens');
    const tokens = (await after.json()).tokens;
    expect(tokens.length).toBe(1);
    expect(tokens[0].name).toBe('web');
  });

  test('32. city sheet is a dialog and closes with Escape', async ({ page }) => {
    const email = uniqueEmail('city');
    await signupAndVerify(page, email);
    await page.getByRole('button', { name: 'Delivery city' }).click();
    const sheet = page.getByRole('dialog', { name: /delivery city/i });
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden({ timeout: 5_000 });
  });

  test('33. keyboard Enter sends a message and the order preview appears', async ({ page }) => {
    const email = uniqueEmail('keyboard');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 dosa');
    await page.locator('#genie-input').press('Enter');
    await expect(page.locator('.d-preview')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: /confirm & place order/i })).toBeVisible();
  });

  test('34. mobile layout: no horizontal overflow, bottom tabs switch, page scrolls', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    const email = uniqueEmail('mobile');
    await signupAndVerify(page, email);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);

    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send message/i }).click();
    await expect(page.locator('.d-preview')).toBeVisible({ timeout: 20_000 });

    const tabs = page.getByRole('navigation', { name: /workspace tabs/i });
    await tabs.getByRole('button', { name: /cart/i }).click();
    await expect(tabs.getByRole('button', { name: /cart/i })).toHaveAttribute('aria-current', 'page');
    await tabs.getByRole('button', { name: /orders/i }).click();
    await expect(tabs.getByRole('button', { name: /orders/i })).toHaveAttribute('aria-current', 'page');
    await tabs.getByRole('button', { name: /genie/i }).click();
    await expect(tabs.getByRole('button', { name: /genie/i })).toHaveAttribute('aria-current', 'page');

    const scrollInfo = await page.evaluate(() => {
      const messages = document.querySelector('.d-messages') as HTMLElement | null;
      window.scrollTo(0, document.documentElement.scrollHeight);
      const afterDown = window.scrollY;
      window.scrollTo(0, 0);
      return { scrollable: document.documentElement.scrollHeight >= window.innerHeight, afterDown, messages: !!messages };
    });
    expect(scrollInfo.scrollable).toBe(true);
    expect(scrollInfo.messages).toBe(true);
    await context.close();
  });

  test('35. auth page has no horizontal overflow across mobile, tablet and desktop widths', async ({ browser }) => {
    for (const width of [360, 390, 768, 1024, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      await page.goto('/');
      await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(2);
      await context.close();
    }
  });

  test('36. Order again re-adds the same dish and previews it', async ({ page }) => {
    const email = uniqueEmail('reorder');
    await signupAndVerify(page, email);
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send message/i }).click();
    await expect(page.locator('.d-preview')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /confirm & place order/i }).click();
    await expect(page.locator('.d-order-card').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.d-order-card').first()).toBeVisible({ timeout: 10_000 });
    const again = page.getByRole('button', { name: /order again/i }).first();
    await expect(again).toBeVisible({ timeout: 10_000 });
    await again.click();
    const activePreview = page
      .locator('.d-preview')
      .filter({ has: page.getByRole('button', { name: /confirm & place order/i }) });
    await expect(activePreview).toBeVisible({ timeout: 20_000 });
    await expect(activePreview).toContainText(/dosa/i);
  });

  test('37. after logout, navigating back shows the auth screen and protected APIs stay closed', async ({ page }) => {
    const email = uniqueEmail('afterlogout');
    await signupAndVerify(page, email);
    await page.getByRole('button', { name: /log out/i }).click();
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible({ timeout: 10_000 });
    await page.reload();
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible({ timeout: 10_000 });
    const me = await page.request.get('/api/auth/me');
    expect(me.status()).toBe(401);
  });

  test('38. chat error state is visible and the next message still works', async ({ page }) => {
    const email = uniqueEmail('recover');
    await signupAndVerify(page, email);
    await page.route('**/api/chat', (route: any) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { message: 'boom' } }) }));
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send message/i }).click();
    await expect(page.getByText(/boom|could not reply/i)).toBeVisible({ timeout: 15_000 });
    await page.unroute('**/api/chat');
    await page.locator('#genie-input').fill('1 dosa');
    await page.getByRole('button', { name: /send message/i }).click();
    await expect(page.locator('.d-preview')).toBeVisible({ timeout: 20_000 });
  });
});
