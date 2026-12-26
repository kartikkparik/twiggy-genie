import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:3010',
    viewport: { width: 1280, height: 800 },
    // Optional override for environments where Playwright's bundled browser
    // cannot start (for example a minimal container with a system Chromium).
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? {
          executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
          args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
        }
      : {},
  },
  webServer: {
    command: 'npx next start -p 3010',
    url: 'http://localhost:3010',
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      NODE_ENV: 'production',
      DATABASE_URL: process.env.DATABASE_URL || '',
      SESSION_SECRET: process.env.SESSION_SECRET || 'dev-only-change-me-please-use-a-long-random-string-xxxxxxxx',
      ALLOW_CONSOLE_MAIL: 'true',
      E2E_TEST_MODE: 'true',
      E2E_TEST_MODE_LOCAL_ONLY: 'true',
      RATE_LIMIT_ENABLED: 'false',
      AUTO_SEED: 'true',
    },
  },
});
