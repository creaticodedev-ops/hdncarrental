// @ts-check
import { defineConfig, devices } from '@playwright/test'

/**
 * Meta Pixel verification suite (desktop + mobile).
 *   npx playwright test -c playwright.meta.config.js
 *
 * Starts the Vite dev server with the localhost guard lifted. fbevents.js is intercepted by the
 * tests, so nothing is ever sent to Meta and the real API is fully mocked.
 */
export default defineConfig({
  testDir: './tests',
  testMatch: /meta-pixel\.spec\.js/,
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5199',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 5'] } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 12'] } },
  ],
  webServer: {
    command: 'npm run dev -- --port 5199 --strictPort',
    cwd: './client',
    url: 'http://localhost:5199',
    reuseExistingServer: true,
    timeout: 120_000,
    env: { VITE_META_PIXEL_ALLOW_LOCALHOST: 'true' },
  },
})
