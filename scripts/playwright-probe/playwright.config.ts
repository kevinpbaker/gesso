import { defineConfig, devices } from '@playwright/test';

const PORT = 5213;

/**
 * Playwright against the docs site's examples, through `withGesso`.
 *
 * Two sets of tests. `helper.pw.ts` is what `gesso-testing/playwright`
 * promises, control by control. The one beside the docs example is the
 * test the browser tests page quotes, so a reader copies something that
 * passes.
 *
 * `CHROME_BIN` uses that Chrome instead of the one Playwright downloads,
 * and `PLAYWRIGHT_PROJECTS=chromium,webkit` picks the browsers.
 */
const chrome = process.env.CHROME_BIN;
const projects = [
  {
    name: 'chromium',
    use: {
      ...devices['Desktop Chrome'],
      launchOptions: chrome === undefined ? {} : { executablePath: chrome, args: ['--no-sandbox'] }
    }
  },
  { name: 'firefox', use: devices['Desktop Firefox'] },
  { name: 'webkit', use: devices['Desktop Safari'] }
];
const wanted = process.env.PLAYWRIGHT_PROJECTS?.split(',');

export default defineConfig({
  testDir: '../..',
  testMatch: ['scripts/playwright-probe/*.pw.ts', 'apps/docs/src/examples/*.pw.ts'],
  outputDir: '../../node_modules/.cache/gesso/playwright',
  forbidOnly: process.env.CI !== undefined,
  // A test that passes on its second try is a helper that does not work.
  retries: 0,
  timeout: 30_000,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}` },
  projects: projects.filter(project => wanted === undefined || wanted.includes(project.name)),
  webServer: {
    command: `npx vite scripts/playwright-probe --port ${PORT} --strictPort`,
    cwd: '../..',
    url: `http://localhost:${PORT}/`
  }
});
