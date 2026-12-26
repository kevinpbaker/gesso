import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

/**
 * What a person who has just made an application does with its devtools.
 *
 * The application is `create-gesso-app`'s, installed from the packed
 * packages, so nothing here is wired by hand: what opens is what the
 * Vite plugin put there. The panel's own answers are unit tested against
 * the runtime. This is whether it is on the page, beside the application
 * and out of its way, and whether a build has any of it.
 */
const { DEVTOOLS_DEV: dev = '', DEVTOOLS_BUILT: built = '', DEVTOOLS_APP: app = '' } = process.env;

const dock = (page: Page) => page.locator('.gesso-devtools-dock');
const button = (page: Page) => page.getByRole('button', { name: 'Open Gesso devtools' });
const tab = (page: Page, name: string) => dock(page).getByRole('button', { name, exact: true });
const row = (page: Page, text: string) => dock(page).locator('.row', { hasText: text });
const report = (page: Page) => dock(page).locator('.report');
const addOne = (page: Page) => page.getByRole('button', { name: 'Add one' });
const clicks = (page: Page, count: number) => expect(page.getByText(`Clicks: ${count}`).first()).toBeAttached();
const canvasBox = async (page: Page) => (await page.locator('#app canvas').boundingBox())!;

/** A browser that does not say it is driven, which is what a person has, and what has a button. */
const asAPerson = (page: Page) =>
  page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));

async function start(page: Page, url = dev): Promise<void> {
  await page.goto(url);
  await expect(addOne(page)).toBeAttached();
}

/** Opens the panel with its key, once the package has loaded. */
async function open(page: Page): Promise<void> {
  await expect(async () => {
    if (!(await dock(page).isVisible())) {
      await page.keyboard.press('Alt+Shift+KeyD');
    }
    await expect(dock(page)).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(row(page, 'Hello from a render worker')).toBeVisible();
}

test('the key opens the panel beside the application, which goes on working', async ({ page }) => {
  await start(page);
  const before = await canvasBox(page);
  await open(page);

  await expect(row(page, '<Switch>')).toHaveCount(1);
  const pane = (await dock(page).boundingBox())!;
  await expect.poll(async () => (await canvasBox(page)).height).toBe(before.height - pane.height);
  expect(pane.y).toBe(before.height - pane.height);
  // Laid out again in the room it has, and still what a press reaches.
  await addOne(page).click();
  await clicks(page, 1);
  await expect(row(page, 'Clicks: 1')).toBeVisible();

  await page.keyboard.press('Alt+Shift+KeyD');
  await expect(dock(page)).toHaveCount(0);
  await expect.poll(async () => (await canvasBox(page)).height).toBe(before.height);
});

test('a person has a button for it, and a test does not', async ({ page }) => {
  await start(page);
  // The bridge that loads with the devtools has loaded by the time the key works.
  await open(page);
  await tab(page, 'Close').click();
  await expect(button(page)).toHaveCount(0);

  await asAPerson(page);
  await start(page);
  await button(page).click();
  await expect(row(page, 'Hello from a render worker')).toBeVisible();
  await expect(button(page)).toBeHidden();
  await tab(page, 'Close').click();
  await expect(button(page)).toBeVisible();
});

test('a node picked on the canvas is the one reported, and the press is not the application’s', async ({ page }) => {
  await start(page);
  await open(page);
  await dock(page).getByLabel('Pick').check();

  const target = (await addOne(page).boundingBox())!;
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 4 });
  // The pointer crosses the column on its way, and each report takes a trip to the worker.
  await expect(dock(page).locator('.row.hovered')).toContainText(/button|Add one/);
  await page.mouse.down();
  await page.mouse.up();
  await expect(report(page)).toContainText('Button');
  await clicks(page, 0);

  await dock(page).getByLabel('Pick').uncheck();
  await addOne(page).click();
  await clicks(page, 1);
});

test('a value typed in the report is the panel’s to hear, and the node takes it', async ({ page }) => {
  await start(page);
  await open(page);
  const heading = row(page, 'Hello from a render worker');
  await heading.click();
  await report(page).locator('dt:text-is("text") + dd').click();
  // Ctrl+F is the application's find, and no key of these is to reach it.
  await page.keyboard.press('ControlOrMeta+KeyA');
  await page.keyboard.type('Typed in the panel');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Typed in the panel')).toBeVisible();
  await expect(page.locator('[data-gesso-semantics]')).toContainText('Typed in the panel');
});

test('it docks to the side, is dragged wider, and comes back where it was after a reload', async ({ page }) => {
  await start(page);
  await open(page);
  await tab(page, 'Dock').click();
  const view = page.viewportSize()!;
  await expect.poll(async () => (await dock(page).boundingBox())!.height).toBe(view.height);

  const edge = (await dock(page).getByRole('separator').boundingBox())!;
  await page.mouse.move(edge.x + 2, 300);
  await page.mouse.down();
  await page.mouse.move(edge.x - 78, 300, { steps: 4 });
  await page.mouse.up();
  const width = (await dock(page).boundingBox())!.width;
  expect(Math.round(width)).toBeGreaterThan(540);
  await expect.poll(async () => (await canvasBox(page)).width).toBe(view.width - width);
  await tab(page, 'Frames').click();
  await expect(dock(page).getByText(/display\d+ Hz/)).toBeVisible();

  await page.reload();
  await expect(dock(page).getByText(/display\d+ Hz/)).toBeVisible();
  expect((await dock(page).boundingBox())!.width).toBe(width);
  await tab(page, 'Tree').click();
  await expect(row(page, 'Hello from a render worker')).toBeVisible();
});

test('it follows a saved screen without closing', async ({ page }) => {
  const file = join(app, 'src/App.tsx');
  const source = readFileSync(file, 'utf8');
  await start(page);
  await open(page);
  try {
    writeFileSync(file, source.replace('Hello from a render worker', 'Hello from a saved file'));
    await expect(row(page, 'Hello from a saved file')).toBeVisible();
  } finally {
    writeFileSync(file, source);
  }
  await expect(row(page, 'Hello from a render worker')).toBeVisible();
});

test('nothing outside the page can ask it anything', async ({ page }) => {
  await start(page);
  await open(page);
  const heard = await page.evaluate(async () => {
    const answers: unknown[] = [];
    addEventListener('message', event => {
      if (event.data?.source === 'gesso-devtools' && event.data.to === 'panel') {
        answers.push(event.data.message);
      }
    });
    postMessage({ source: 'gesso-devtools', to: 'page', message: { type: 'hello' } }, '*');
    await new Promise(resolve => setTimeout(resolve, 500));
    return answers;
  });
  expect(heard).toEqual([]);
});

test('a build has none of it', async ({ page }) => {
  await asAPerson(page);
  await start(page, built);
  await addOne(page).click();
  await clicks(page, 1);
  await page.keyboard.press('Alt+Shift+KeyD');
  await page.waitForTimeout(1_000);
  await expect(dock(page)).toHaveCount(0);
  await expect(button(page)).toHaveCount(0);
  expect(await page.evaluate(() => '__GESSO_DEVTOOLS__' in window)).toBe(false);
});

// TEMPORARY: pictures in the job log, because this branch's author has no browser. Removed before review.
test('pictures', async ({ page }, info) => {
  const shot = async (name: string) =>
    console.log(
      `SHOT ${info.project.name}-${name} ${(await page.screenshot({ type: 'jpeg', quality: 55, scale: 'css' })).toString('base64')}`
    );
  await asAPerson(page);
  await page.setViewportSize({ width: 1000, height: 700 });
  await start(page);
  await expect(button(page)).toBeVisible();
  await page.waitForTimeout(500);
  await shot('button');
  await open(page);
  await row(page, 'Hello from a render worker').click();
  await page.waitForTimeout(500);
  await shot('bottom');
  if (info.project.name !== 'chromium') return;
  await tab(page, 'Dock').click();
  await page.waitForTimeout(500);
  await shot('right');
  await tab(page, 'Frames').click();
  await page.waitForTimeout(1500);
  await shot('frames');
  await tab(page, 'Dock').click();
  await tab(page, 'Tree').click();
  await page.setViewportSize({ width: 460, height: 360 });
  await page.waitForTimeout(500);
  await shot('small');
  await tab(page, 'Actions').click();
  await page.waitForTimeout(200);
  await shot('actions');
});
