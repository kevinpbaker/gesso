import type { Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

/**
 * A `DataGrid` over a million rows that load as they are scrolled to, in
 * a real browser: `/?rows`, which is `Rows.tsx`.
 *
 * What the grid holds is unit tested. This looks at what is on screen,
 * which only a browser can say: that a fast scroll ends on rows and not
 * on bars or blank canvas, 28 million pixels down as at the top, and
 * that what a scroll left drawn is what the same rows look like drawn
 * from nothing.
 */
test.beforeEach(async ({ page }) => {
  await page.goto('/?rows');
  await expect(status(page)).toHaveText(/^1000000 rows, /);
});

const status = (page: Page) => page.getByRole('status');
const grid = (page: Page) => page.getByRole('grid', { name: 'Pieces' });
const header = (page: Page, name: string) => page.getByRole('columnheader', { name });

/** The rows mounted now: piece, name and count of each, top to bottom. */
const rowsOf = (page: Page): Promise<string[][]> =>
  grid(page).evaluate(element =>
    [...element.querySelectorAll('[role=row]')]
      .map(
        row =>
          [
            Number(row.getAttribute('aria-rowindex')),
            [...row.querySelectorAll('[role=gridcell]')].map(
              cell => cell.getAttribute('aria-label') ?? cell.textContent ?? ''
            )
          ] as const
      )
      .filter(([, cells]) => cells.length > 0)
      .sort(([a], [b]) => a - b)
      .map(([, cells]) => cells)
  );

/** Waits until nothing is on its way, and says which pieces are mounted. */
async function settled(page: Page): Promise<number[]> {
  await expect(status(page)).toHaveText(/rows, \d+ requests$/);
  await expect(page.getByRole('gridcell', { name: 'Loading' })).toHaveCount(0);
  return (await rowsOf(page)).map(([piece]) => Number(piece));
}

/**
 * A picture of the app once it has stopped moving: a turn of the wheel
 * glides for a few frames after the turn.
 */
async function still(page: Page): Promise<Buffer> {
  let before = await page.locator('#app').screenshot();
  for (;;) {
    await page.waitForTimeout(100);
    const now = await page.locator('#app').screenshot();
    if (now.equals(before)) {
      return now;
    }
    before = now;
  }
}

interface Looked {
  readonly picture: string;
  /** How many lines of text the first column shows. */
  readonly lines: number;
  /** The dark pixels on each line of them in the first column, top to bottom. */
  readonly ink: readonly number[];
}

/**
 * Looks at the drawn rows. Down the first two columns no gap between one
 * line of text and the next may be as tall as a row: a blank row, one
 * drawn over another or a bar still in place each leave one.
 */
async function look(page: Page, name: string): Promise<Looked> {
  const png = await still(page);
  await test.info().attach(name, { body: png, contentType: 'image/png' });
  const picture = png.toString('base64');
  const box = (await grid(page).boundingBox())!;
  const app = (await page.locator('#app').boundingBox())!;
  const found = await page.evaluate(
    async ({ picture, top, left, height }) => {
      const bytes = Uint8Array.from(atob(picture), char => char.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const HEADER = 32;
      return [
        [left + 8, 94],
        [left + 118, 114]
      ].map(([x, width]) => {
        const from = Math.round(top + HEADER + 2);
        const tall = Math.floor(height - HEADER - 4);
        const { data } = ctx.getImageData(x!, from, width!, tall);
        const ink = Array.from({ length: tall }, () => 0);
        for (let y = 0; y < tall; y++) {
          for (let at = 0; at < width!; at++) {
            const pixel = (y * width! + at) * 4;
            // Dark, as text is: neither a line between cells nor a bar.
            if (data[pixel]! + data[pixel + 1]! + data[pixel + 2]! < 360) {
              ink[y]! += 1;
            }
          }
        }
        const inked = ink.flatMap((count, y) => (count > 0 ? [y] : []));
        let gap = inked[0] ?? tall;
        let lines = inked.length > 0 ? 1 : 0;
        for (let index = 1; index < inked.length; index++) {
          const between = inked[index]! - inked[index - 1]! - 1;
          gap = Math.max(gap, between);
          lines += between > 6 ? 1 : 0;
        }
        const dark = Array.from({ length: 70 }, (_, y) =>
          Math.min(
            ...Array.from({ length: width! }, (_, at) => {
              const pixel = (y * width! + at) * 4;
              return data[pixel]! + data[pixel + 1]! + data[pixel + 2]!;
            })
          )
        );
        return { gap: Math.max(gap, tall - 1 - (inked.at(-1) ?? -1)), lines, ink, dark };
      });
    },
    { picture, top: box.y - app.y, left: box.x - app.x, height: box.height }
  );
  console.log(
    `LOOK ${test.info().project.name} | ${name} | gaps ${found.map(f => f.gap).join(' ')} | lines ${found.map(f => f.lines).join(' ')}`
  );
  console.log(`DARK ${test.info().project.name} | ${name} | ${found.map(f => f.dark.join(' ')).join(' || ')}`);
  for (const { gap } of found) {
    expect.soft(gap, `${name}: the tallest gap between two lines of text`).toBeLessThan(28);
  }
  return { picture, lines: found[0]!.lines, ink: found[0]!.ink };
}

/** The same rows drawn from nothing, by a canvas made one pixel wider and back. */
async function redrawn(page: Page, name: string): Promise<string> {
  for (const width of ['441px', '440px']) {
    await page.locator('#app').evaluate((element, to) => (element.style.width = to), width);
    await page.waitForTimeout(150);
  }
  return (await look(page, name)).picture;
}

/**
 * Turns the wheel a little at a time over rows that are loaded, and
 * expects the drawing to move by exactly that much each time. Far down,
 * a position that lost its last digits would move in jumps.
 */
async function creep(page: Page, by: number, name: string): Promise<void> {
  let before = (await look(page, name)).ink;
  for (let turn = 1; turn <= 5; turn++) {
    await page.mouse.wheel(0, by);
    const { ink } = await look(page, `${name}, turn ${turn}`);
    const was = before;
    const off = Array.from({ length: 101 }, (_, at) => at - 50).map(shift => ({
      shift,
      // Away from both edges, where a line is cut.
      wrong: ink.slice(60, -60).reduce((sum, count, y) => sum + Math.abs(count - was[y + 60 + shift]!), 0)
    }));
    const best = off.reduce((a, b) => (b.wrong < a.wrong ? b : a));
    console.log(`CREEP ${test.info().project.name} | ${name} ${turn} | moved ${best.shift} | off by ${best.wrong}`);
    expect.soft(best.shift, `${name}, turn ${turn}`).toBe(by);
    before = ink;
  }
}

const consecutive = (pieces: readonly number[], by = 1): boolean =>
  pieces.every((piece, at) => at === 0 || piece === pieces[at - 1]! + by);

test('ends a fast scroll on rows, after few requests', async ({ page }) => {
  await look(page, 'first rows');
  await grid(page).hover();
  for (let turn = 0; turn < 40; turn++) {
    await page.mouse.wheel(0, 20_000);
  }
  const pieces = await settled(page);
  expect(pieces[0]).toBeGreaterThan(1000);
  expect(consecutive(pieces)).toBe(true);
  const { picture } = await look(page, 'after a fast scroll');
  expect.soft((await redrawn(page, 'after a fast scroll, drawn again')) === picture).toBe(true);

  await grid(page).hover();
  await creep(page, 40, 'a slow scroll');

  // Forty turns of the wheel went over hundreds of pages.
  const requests = Number(/, (\d+) requests/.exec((await status(page).textContent())!)![1]);
  console.log(`REQUESTS ${test.info().project.name} ${requests}`);
  expect(requests).toBeLessThan(120);
});

test('drags the scrollbar to the last of a million rows', async ({ page }) => {
  const box = (await grid(page).boundingBox())!;
  const x = box.x + box.width - 5;
  await page.mouse.move(x, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(x, box.y + box.height / 2, { steps: 12 });
  await look(page, 'half way').catch(() => {});
  console.log('HALF', JSON.stringify((await rowsOf(page)).slice(0, 3)));
  await page.mouse.move(x, box.y + box.height + 40, { steps: 12 });
  await page.mouse.up();
  await page.mouse.move(2, 2);

  await expect(page.getByRole('gridcell', { name: '1000000', exact: true })).toHaveCount(1);
  const pieces = await settled(page);
  expect(pieces.at(-1)).toBe(1_000_000);
  expect(consecutive(pieces)).toBe(true);
  const { picture, lines } = await look(page, 'the last rows');
  expect(lines).toBeGreaterThan(8);
  expect.soft((await redrawn(page, 'the last rows, drawn again')) === picture).toBe(true);

  await grid(page).hover();
  await creep(page, -40, 'a slow scroll back up');
});

test('sorts and filters from the top', async ({ page }) => {
  await grid(page).hover();
  await page.mouse.wheel(0, 60_000);
  await settled(page);

  await header(page, 'Piece').click();
  await header(page, 'Piece').click();
  await expect(page.getByRole('gridcell', { name: '1000000', exact: true })).toHaveCount(1);
  let pieces = await settled(page);
  expect(pieces[0]).toBe(1_000_000);
  expect(consecutive(pieces, -1)).toBe(true);
  await look(page, 'sorted downward');

  await page.getByRole('textbox', { name: 'Find' }).fill('Plate');
  await expect(status(page)).toHaveText(/^250000 rows/);
  pieces = await settled(page);
  expect(pieces[0]).toBe(999_999);
  expect(new Set((await rowsOf(page)).map(([, name]) => name))).toEqual(new Set(['Plate']));
  await look(page, 'only plates');

  await page.getByRole('textbox', { name: 'Find' }).fill('Teapot');
  await expect(status(page)).toHaveText(/^0 rows/);
  // The columns stay when nothing is found.
  await expect(header(page, 'Count')).toHaveCount(1);
  await page.getByRole('textbox', { name: 'Find' }).clear();
  await expect(status(page)).toHaveText(/^1000000 rows/);
  await settled(page);
  await look(page, 'all of them again');
});

test('edits a cell, and puts back what is refused', async ({ page }) => {
  test.setTimeout(60_000);
  const count = async (row: number): Promise<string> => (await rowsOf(page))[row]![2]!;
  const cell = grid(page).locator('[role=row][aria-rowindex="4"] [role=gridcell]').last();

  const say = async (at: string): Promise<void> => {
    await page.waitForTimeout(400);
    const boxes = await page
      .getByRole('textbox')
      .evaluateAll(all =>
        all.map(box => [box.tagName, box.getAttribute('aria-label'), (box as HTMLInputElement).value, box.textContent])
      );
    const at2 = await page.evaluate(() => {
      const on = document.activeElement;
      return [on?.tagName, on?.getAttribute('role'), on?.getAttribute('aria-label'), (on as HTMLInputElement)?.value];
    });
    console.log(
      `EDIT ${test.info().project.name} | ${at} | ${JSON.stringify((await rowsOf(page))[2])} | ${JSON.stringify(boxes)} | on ${JSON.stringify(at2)} | ${await status(page).textContent()}`
    );
  };
  // Slowly, as a person would.
  await cell.dblclick();
  await say('A double click');
  await page.keyboard.press('ControlOrMeta+a');
  await say('A select all');
  await page.keyboard.type('41');
  await say('A typed');
  await page.keyboard.press('Enter');
  await say('A entered');
  // Over the cell.
  await cell.click();
  await say('B click');
  await page.keyboard.type('43');
  await say('B typed');
  await page.keyboard.press('Enter');
  await say('B entered');
  await cell.click();
  await page.keyboard.type('44');
  await page.keyboard.press('Enter');
  await say('C all at once');
  await cell.dblclick();
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  await say('D double click and on');
  await cell.dblclick();
  await page.keyboard.press('ControlOrMeta+a');
  await say('E double click, select all');
  await page.keyboard.press('Escape');
  await say('E escape');
  await cell.dblclick();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('42');
  await page.keyboard.press('Enter');
  await expect.poll(() => count(2)).toBe('42');
  await settled(page);
  expect(await count(2)).toBe('42');
  await look(page, 'a count changed');

  await cell.click();
  await page.keyboard.type('500');
  await page.keyboard.press('Enter');
  await expect.poll(() => count(2)).toBe('500');
  await expect(status(page)).toHaveText('A shelf holds 99.');
  expect(await count(2)).toBe('42');
  await look(page, 'a count refused');
});

test('shows bars where a load failed, and rows once it is tried again', async ({ page }) => {
  await page.getByRole('button', { name: 'Go to 500,000' }).click();
  await expect(status(page)).toHaveText('The stockroom did not answer.');
  await expect(page.getByRole('gridcell', { name: 'Loading' }).first()).toBeAttached();
  await look(page, 'a load that failed');

  await page.getByRole('button', { name: 'Retry' }).click();
  const pieces = await settled(page);
  expect(pieces).toContain(500_000);
  expect(consecutive(pieces)).toBe(true);
  await look(page, 'tried again');
});

test('the docs page over a hundred thousand rows ends a fast scroll on rows too', async ({ page }) => {
  await page.goto('/?example=recipeserverrows');
  const stock = page.getByRole('grid', { name: 'Stockroom' });
  await expect(page.getByRole('gridcell', { name: 'Loading' })).toHaveCount(0);
  await stock.hover();
  for (let turn = 0; turn < 20; turn++) {
    await page.mouse.wheel(0, 9000);
  }
  await expect(stock).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('gridcell', { name: 'Loading' })).toHaveCount(0);
  await test
    .info()
    .attach('the stockroom', { body: await page.locator('#app').screenshot(), contentType: 'image/png' });
});
