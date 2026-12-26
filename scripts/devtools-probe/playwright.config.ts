import { defineConfig, devices } from '@playwright/test';

/**
 * The devtools in the page of a new application, in the three browsers
 * Playwright brings. `scripts/check-devtools.ts` makes the application,
 * serves it and says where it is.
 *
 * `CHROME_BIN` and `PLAYWRIGHT_PROJECTS` do here what they do in
 * `scripts/playwright-probe/playwright.config.ts`.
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
  testDir: '.',
  testMatch: '*.pw.ts',
  outputDir: '../../node_modules/.cache/gesso/devtools-probe',
  forbidOnly: process.env.CI !== undefined,
  retries: 0,
  // One at a time: a test here saves a file of the application they all look at.
  workers: 1,
  timeout: 30_000,
  reporter: 'list',
  projects: projects.filter(project => wanted === undefined || wanted.includes(project.name))
});
