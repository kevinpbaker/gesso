import type { Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

/**
 * `DockLayout` in a real browser, on the docs site's packing desk:
 * dragged with the mouse, driven from the keyboard, and reloaded.
 *
 * Which place each point means is unit tested. This is what only a
 * browser says: that a press on a drawn tab carries it, that the keys
 * and the menu reach the tab they should, and that the arrangement is
 * there after the page has gone and come back.
 */
test.beforeEach(async ({ page }) => {
  await page.goto('/?example=docklayout');
  await expect(tab(page, 'Orders')).toBeAttached();
});

const tab = (page: Page, name: string) => page.getByRole('tab', { name });
const panel = (page: Page, name: string) => page.getByRole('tabpanel', { name });
const strips = (page: Page) => page.getByRole('tablist', { name: 'Desk' });

/** Where a panel is, in whole pixels, once it has stopped changing. */
async function boxOf(page: Page, name: string): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = (await panel(page, name).boundingBox())!;
  return {
    x: Math.round(box.x),
    y: Math.round(box.y),
    width: Math.round(box.width),
    height: Math.round(box.height)
  };
}

/** Takes hold of a tab, and holds it at a share of a panel's box. */
async function carry(page: Page, name: string, over: string, across: number, down: number): Promise<void> {
  const from = (await tab(page, name).boundingBox())!;
  const to = (await panel(page, over).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width * across, to.y + to.height * down, { steps: 12 });
}

test('drags a tab to a side, into other tabs, and along the edge', async ({ page }) => {
  await expect(strips(page)).toHaveCount(3);
  const whole = await boxOf(page, 'Packing');

  await carry(page, 'Note', 'Packing', 0.9, 0.6);
  await page.mouse.up();
  await expect(strips(page)).toHaveCount(4);
  await expect.poll(async () => (await boxOf(page, 'Note')).width).toBeLessThan(whole.width * 0.6);
  expect((await boxOf(page, 'Note')).x).toBeGreaterThan((await boxOf(page, 'Packing')).x);

  await carry(page, 'Orders', 'Packing', 0.5, 0.6);
  await page.mouse.up();
  await expect(strips(page)).toHaveCount(3);
  await expect(tab(page, 'Orders')).toHaveAttribute('aria-selected', 'true');
  await expect(panel(page, 'Packing')).toHaveCount(0);

  await carry(page, 'Packing', 'Low stock', 0.5, 0.98);
  await page.mouse.up();
  await expect(strips(page)).toHaveCount(4);
  await expect.poll(async () => (await boxOf(page, 'Packing')).y).toBeGreaterThan((await boxOf(page, 'Low stock')).y);
});

test('puts a tab back when Escape is pressed', async ({ page }) => {
  const before = await boxOf(page, 'Packing');
  await carry(page, 'Note', 'Packing', 0.9, 0.6);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(strips(page)).toHaveCount(3);
  expect(await boxOf(page, 'Packing')).toEqual(before);
});

test('keeps what was typed in a panel that moves', async ({ page }) => {
  await tab(page, 'Note').click();
  const note = page.getByRole('textbox', { name: 'For the packers' });
  await note.fill('Two boxes.');
  await carry(page, 'Note', 'Orders', 0.5, 0.6);
  await page.mouse.up();
  await expect(tab(page, 'Packing')).toHaveAttribute('aria-selected', 'true');
  await expect(note).toHaveText('Two boxes.');
  await note.fill('Three boxes.');
  await expect(note).toHaveText('Three boxes.');
});

test('is arranged from the keyboard', async ({ page }) => {
  const { x } = await boxOf(page, 'Packing');
  await tab(page, 'Packing').click();
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, 'Note')).toHaveAttribute('aria-selected', 'true');

  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: 'Split' })).toBeAttached();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('menuitem', { name: 'Left' })).toBeAttached();
  await page.keyboard.press('Enter');
  await expect(strips(page)).toHaveCount(4);
  await expect.poll(async () => (await boxOf(page, 'Note')).x).toBe(x);
  await expect.poll(async () => (await boxOf(page, 'Packing')).x).toBeGreaterThan(x);

  // The first menu has gone, so the next press is not one it takes.
  await expect(page.getByRole('menuitem')).toHaveCount(0);

  // The keyboard went along: the same keys act on the tab that moved.
  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: 'Split' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem')).toHaveCount(0);

  const divider = page.getByRole('separator', { name: 'Resize Orders' });
  const { width } = await boxOf(page, 'Orders');
  await divider.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async () => (await boxOf(page, 'Orders')).width).toBe(width + 50);
});

test('drags a divider', async ({ page }) => {
  const { width } = await boxOf(page, 'Orders');
  const box = (await page.getByRole('separator', { name: 'Resize Orders' }).boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await boxOf(page, 'Orders')).width).toBe(width + 60);
});

test('comes back as it was left after a reload', async ({ page }) => {
  await carry(page, 'Note', 'Packing', 0.9, 0.6);
  await page.mouse.up();
  await expect(strips(page)).toHaveCount(4);
  const { height } = await boxOf(page, 'Note');
  await tab(page, 'Low stock').click();
  await page.keyboard.press('Delete');
  await expect(tab(page, 'Low stock')).toHaveCount(0);
  await expect(strips(page)).toHaveCount(3);
  // The note has the height the stock gave up.
  await expect.poll(async () => (await boxOf(page, 'Note')).height).toBeGreaterThan(height);
  const left = await boxOf(page, 'Note');
  // Longer than a change waits to be written.
  await page.waitForTimeout(600);

  await page.reload();
  await expect(strips(page)).toHaveCount(3);
  await expect(tab(page, 'Low stock')).toHaveCount(0);
  await expect.poll(() => boxOf(page, 'Note')).toEqual(left);

  await page.getByRole('button', { name: 'Low stock' }).click();
  await expect(panel(page, 'Low stock')).toHaveCount(1);
});
