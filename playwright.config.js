import { defineConfig, devices } from '@playwright/test';

// Own ports, never the everyday app's (5173 / the API on 8000): the suite
// wipes transactions.
const E2E_PORT = process.env.E2E_PORT || '5180';
const BASE_URL = process.env.E2E_BASE_URL || `http://localhost:${E2E_PORT}`;
const API_BASE = process.env.E2E_API_BASE || 'http://localhost:8010';

export default defineConfig({
  testDir: './e2e',
  // Output goes here; gitignored.
  outputDir: './test-results',

  // Each spec gets its own context so storageState from auth.setup doesn't
  // leak between unrelated suites unless they opt in.
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['html']] : 'list',

  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'setup',
      testMatch: /.*\.setup\.js/,
    },
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/user.json',
      },
      dependencies: ['setup'],
    },
  ],

  // Vite dev server proxying /api to the e2e backend. Start the backend first
  // with ../expense_tracker_v2/go/scripts/e2e.sh (a disposable database on
  // port 8010).
  webServer: {
    command: `npm run dev -- --port ${E2E_PORT} --strictPort`,
    env: { VITE_API_PROXY: API_BASE },
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
