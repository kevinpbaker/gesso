import type { Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

/**
 * Things dragged out of the canvas with a real mouse, onto a box of the
 * page's own beside it, which is as far as a browser under test can see
 * them go. That box hears what any other window would be handed.
 *
 * Where they go from there is the system's: `pnpm check:desktop` drops
 * files from a desktop window into a real folder.
 */
test.beforeEach(async ({ page }) => {
  await page.goto('/?example=dragout');
  await expect(card(page, 'Low stock')).toBeAttached();
  await page.evaluate(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    for (const type of ['pointerdown', 'dragstart', 'dragend']) {
      addEventListener(type, event => {
        const { target } = event;
        heard.push(`${type} on ${(target as Element).tagName}`);
        // What Chromium is to fetch, which it keeps to itself once the drag has started.
        const fetches =
          event instanceof DragEvent && type === 'dragstart' && event.dataTransfer!.getData('DownloadURL');
        if (fetches) Object.assign(window, { fetches });
      });
    }
    const box = document.createElement('div');
    box.id = 'elsewhere';
    box.style.cssText = 'position: fixed; left: 520px; top: 40px; width: 200px; height: 200px; background: #eee';
    box.addEventListener('dragover', event => event.preventDefault());
    box.addEventListener('drop', event => {
      event.preventDefault();
      const { types, files } = event.dataTransfer!;
      const got = Object.fromEntries(types.map(type => [type.toLowerCase(), event.dataTransfer!.getData(type)]));
      Object.assign(window, { got: { ...got, fileNames: Array.from(files, file => `${file.name} ${file.type}`) } });
    });
    document.body.append(box);
  });
});

const card = (page: Page, name: string) => page.getByRole('group', { name });

/** Rests on a card, takes it, and lets go on the box outside the canvas. */
async function dragToElsewhere(page: Page, name: string): Promise<Record<string, unknown>> {
  const from = (await card(page, name).boundingBox())!;
  const at = { x: from.x + 40, y: from.y + from.height / 2 };
  await page.mouse.move(at.x - 5, at.y);
  await page.mouse.move(at.x, at.y);
  // The page is told what is here before the press; see `attachDragOut`.
  await expect
    .poll(() => page.evaluate(({ x, y }) => (document.elementFromPoint(x, y) as HTMLElement).draggable, at))
    .toBe(true);
  await page.mouse.down();
  await page.mouse.move(at.x + 40, at.y, { steps: 4 });
  await page.mouse.move(620, 140, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => ('got' in window ? 'dropped' : (window as unknown as { heard: string[] }).heard)))
    .toBe('dropped');
  return page.evaluate(() => (window as unknown as { got: Record<string, unknown> }).got);
}

test('text and a link leave the canvas, and the application hears where the drag got to', async ({ page }) => {
  const got = await dragToElsewhere(page, 'Order #4800');
  expect(got['text/uri-list']).toBe('https://desk.example/orders/4800');
  expect(got['text/plain']).toMatch(/^Order #4800 for /);
  await expect(page.getByText(/^Order #4800 was/)).toBeAttached();
  // The canvas is its own again: a press on nothing in particular drags nothing.
  await page.mouse.move(460, 440);
  await expect.poll(() => page.evaluate(() => document.querySelector('canvas')!.draggable)).toBe(false);
});

test('a file leaves as one that Chromium fetches from the page', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'No other engine takes a file from a page.');
  await dragToElsewhere(page, 'Low stock');
  const fetches = await page.evaluate(() => (window as unknown as { fetches: string }).fetches);
  expect(fetches).toMatch(/^text\/csv:Low stock\.csv:blob:/);
  const fetched = await page.evaluate(
    url => fetch(url).then(answer => answer.text()),
    fetches.replace('text/csv:Low stock.csv:', '')
  );
  expect(fetched).toContain('Moss mug,4');
});

test('a picture leaves from the image over its place', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', "Playwright's WebKit hangs on any picture dragged from a page, a bare one too.");
  const got = await dragToElsewhere(page, 'Shelf label');
  // Each engine has its own way of saying that there is a picture in the drag.
  expect(JSON.stringify(got)).toMatch(/image\/png|text\/html|Files/i);
});
