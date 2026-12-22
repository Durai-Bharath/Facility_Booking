// @ts-check
const path = require('path')
const { defineConfig, devices } = require('@playwright/test')
const { ensureClockEnv } = require('./support/clock.cjs')

ensureClockEnv()
const BACKEND_PORT = process.env.E2E_BACKEND_PORT || '8199'
const FRONTEND_PORT = process.env.E2E_FRONTEND_PORT || '4299'
process.env.E2E_BACKEND_PORT = BACKEND_PORT
process.env.E2E_FRONTEND_PORT = FRONTEND_PORT
const frontendDir = path.resolve(__dirname, '../frontend')
// Own ports and build folder let several runs work side by side (docs/TESTING.md).
const distDir = path.resolve(__dirname, process.env.E2E_DIST_DIR || '.dist')

module.exports = defineConfig({
  testDir: './tests',
  // One shared, seeded database: tests change it, so they run one at a time in a fixed order.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    // E2E_BROWSER_CHANNEL=chrome uses an installed Google Chrome instead of `npx playwright install chromium`.
    ...devices['Desktop Chrome'],
    channel: process.env.E2E_BROWSER_CHANNEL || undefined,
    timezoneId: 'Asia/Kolkata',
    locale: 'en-IN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'seed', testMatch: /seed\.setup\.js/ },
    { name: 'desktop', dependencies: ['seed'], testIgnore: /mobile\.spec\.js/ },
    { name: 'mobile', dependencies: ['desktop'], testMatch: /mobile\.spec\.js$/, use: { ...devices['Pixel 7'], channel: process.env.E2E_BROWSER_CHANNEL || undefined } },
  ],
  webServer: [
    {
      command: 'node support/backend.cjs',
      url: `http://localhost:${BACKEND_PORT}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      // The production build, with the backend reached through the preview server's /api proxy.
      command: `npx vite build --outDir "${distDir}" --emptyOutDir --logLevel warn && npx vite preview --outDir "${distDir}" --port ${FRONTEND_PORT} --strictPort`,
      cwd: frontendDir,
      env: { VITE_BACKEND_URL: '', VITE_DEV_PROXY_TARGET: `http://localhost:${BACKEND_PORT}` },
      url: `http://localhost:${FRONTEND_PORT}`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
})
