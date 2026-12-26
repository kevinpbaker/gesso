import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * What a browser does to a page for a screen reader, done as the browser
 * does it: a key aimed at an element that has no focus, for a value
 * stepped, and an element scrolled into view. No screen reader runs here;
 * `check-webkitgtk-a11y.ts` asks through the interface one uses. Plain
 * Playwright, with none of `gesso-testing/playwright`'s own scrolling.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/?assistive');
  await expect(named(page, 'Order 0')).toBeAttached();
  // Long enough for what is out of sight to have been placed.
  await expect.poll(async () => (await box(named(page, 'Line 59'))).height).toBeGreaterThan(0);
});

const named = (page: Page, name: string): Locator =>
  page.locator(`[data-gesso-semantics] [role=button][aria-label="${name}"]`);

const box = (locator: Locator) =>
  locator.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  });

/** Presses the canvas where the page has an element, as a pointer would, and says what the app had there. */
async function pressAt(page: Page, locator: Locator): Promise<void> {
  // Once it has stopped moving.
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await box(locator));
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
  const { x, y, width, height } = await box(locator);
  await page.mouse.click(x + width / 2, y + height / 2);
}

/** What a browser makes of a screen reader's "increment" on an element: a key it did not get from a keyboard. */
const aim = (locator: Locator, key: string) =>
  locator.evaluate((element, name) => {
    for (const type of ['keydown', 'keyup']) {
      element.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true }));
    }
  }, key);

test('steps the slider and the number field it is asked to, and not what has focus', async ({ page }) => {
  const volume = page.locator('[data-gesso-semantics] [role=slider]');
  const guests = page.locator('[data-gesso-semantics] [role=spinbutton]');
  await pressAt(page, guests);
  await expect(page.locator('[data-gesso-editing][aria-label="Guests"]')).toBeFocused();

  await aim(volume, 'ArrowRight');
  await expect(volume).toHaveAttribute('aria-valuenow', '45');
  await aim(volume, 'ArrowLeft');
  await aim(volume, 'ArrowLeft');
  await expect(volume).toHaveAttribute('aria-valuenow', '35');
  await expect(guests).toHaveAttribute('aria-valuenow', '2');

  await aim(guests, 'ArrowUp');
  await expect(guests).toHaveAttribute('aria-valuenow', '3');
  await expect(volume).toHaveAttribute('aria-valuenow', '35');
});

test('scrolls the app to an element brought into view', async ({ page }) => {
  const line = named(page, 'Line 41');
  await line.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await pressAt(page, line);
  await expect(page.getByText('Pressed Line 41')).toBeAttached();

  // And back, by a page at a time, as TalkBack scrolls.
  const { y } = await box(line);
  await line.evaluate(element => {
    let holder = element.parentElement!;
    while (holder.scrollTop === 0) holder = holder.parentElement!;
    holder.scrollBy(0, -3 * holder.clientHeight);
  });
  await expect.poll(async () => (await box(line)).y).toBeGreaterThan(y + 400);
  const shown = named(page, 'Line 31');
  await shown.evaluate(element => element.scrollIntoView({ block: 'nearest' }));
  await pressAt(page, shown);
  await expect(page.getByText('Pressed Line 31')).toBeAttached();
});

test('has the elements where a wheel scrolled the app to', async ({ page }) => {
  const line = named(page, 'Line 0');
  const { x, y } = await box(line);
  await page.mouse.move(x + 20, y + 40);
  await page.mouse.wheel(0, 700);
  // All the way: a row picked while the list still glides may be gone by the press.
  await expect.poll(async () => (await box(line)).y).toBeLessThanOrEqual(y - 699);
  const seen = await page.evaluate(top => {
    const lines = [...document.querySelectorAll('[data-gesso-semantics] [aria-label^="Line "]')];
    return lines.find(element => element.getBoundingClientRect().y > top + 30)!.getAttribute('aria-label')!;
  }, y);
  await pressAt(page, named(page, seen));
  await expect(page.getByText(`Pressed ${seen}`)).toBeAttached();
});

test('reaches rows that were not there, from one to the next, and in the middle of two million', async ({ page }) => {
  const last = () =>
    page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-gesso-semantics] [aria-label^="Order "]')];
      return Math.max(...rows.map(row => Number(row.getAttribute('aria-label')!.slice('Order '.length))));
    });
  for (let step = 0; step < 4; step++) {
    const before = await last();
    await named(page, `Order ${before}`).evaluate(element => element.scrollIntoView({ block: 'nearest' }));
    await expect.poll(last).toBeGreaterThan(before);
  }

  // Further than a browser can place anything.
  const list = page.locator('[data-gesso-semantics] [role=list][aria-label="Orders"]');
  for (let step = 0; step < 6; step++) {
    const before = await last();
    await list.evaluate(element => element.scrollTo(0, 11_000_000));
    await expect.poll(last).toBeGreaterThan(before + 1000);
    // The app's own place for it is held back while a reader scrolls.
    await page.waitForTimeout(400);
  }
  const far = (await last()) - 5;
  expect(far).toBeGreaterThan(600_000);
  const row = named(page, `Order ${far}`);
  await row.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await pressAt(page, row);
  await expect(page.getByText(`Pressed Order ${far}`)).toBeAttached();
});
