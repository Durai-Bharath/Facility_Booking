// @ts-check
// Builds the user manuals (manuals/*.pdf): seeds the same throwaway stack as the E2E tests, takes
// screenshots of the real app, then renders manuals/src/*.md to PDF.  Run: npm run manuals
const base = require('./playwright.config.js')

module.exports = {
  ...base,
  testDir: '.',
  reporter: [['list']],
  timeout: 120_000,
  use: { ...base.use, viewport: { width: 1280, height: 800 }, trace: 'off', screenshot: 'off' },
  projects: [
    { name: 'seed', testMatch: /tests\/seed\.setup\.js/ },
    { name: 'manuals', dependencies: ['seed'], testMatch: /manuals\/.*\.manual\.js/ },
  ],
}
