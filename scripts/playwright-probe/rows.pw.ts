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

const ROW = 28;
const HEADER = 32;
/** The columns `Rows.tsx` has, past which is the scrollbar, which fades. */
const ACROSS = 350;

const app = (page: Page) => page.locator('#app');
const status = (page: Page) => page.getByRole('status');
const grid = (page: Page) => page.getByRole('grid', { name: 'Pieces' });
const header = (page: Page, name: string) => page.getByRole('columnheader', { name });
const loading = (page: Page) => page.getByRole('gridcell', { name: 'Loading' });

/** The rows mounted now: piece, name and count of each, top to bottom. */
const rowsOf = (page: Page): Promise<string[][]> =>
  grid(page).evaluate(element =>
    [...element.querySelectorAll('[role=row]')]
      .map(row => ({
        at: Number(row.getAttribute('aria-rowindex')),
        cells: [...row.querySelectorAll('[role=gridcell]')].map(cell => cell.getAttribute('aria-label') ?? '')
      }))
      .filter(row => row.cells.length > 0)
      .sort((a, b) => a.at - b.at)
      .map(row => row.cells)
  );

/** Waits until nothing is on its way, and says which pieces are mounted. */
async function settled(page: Page): Promise<number[]> {
  await expect(status(page)).toHaveText(/rows, \d+ requests$/);
  await expect(loading(page)).toHaveCount(0);
  return (await rowsOf(page)).map(([piece]) => Number(piece));
}

const consecutive = (pieces: readonly number[], by = 1): boolean =>
  pieces.length > 0 && pieces.every((piece, at) => at === 0 || piece === pieces[at - 1]! + by);

/**
 * A picture of the app once it has stopped moving: a turn of the wheel
 * glides for a few frames after the turn.
 */
async function still(page: Page): Promise<Buffer> {
  // In CSS pixels, whatever the device draws in.
  let before = await app(page).screenshot({ scale: 'css' });
  for (;;) {
    await page.waitForTimeout(150);
    const now = await app(page).screenshot({ scale: 'css' });
    if (now.equals(before)) {
      return now;
    }
    before = now;
  }
}

interface Looked {
  readonly picture: Buffer;
  /** For each of the first two columns, how much of it is dark on each line of pixels under the header. */
  readonly ink: readonly (readonly number[])[];
}

/** Looks at the rows as they are drawn, keeping the picture with the test's results. */
async function look(page: Page, name: string): Promise<Looked> {
  const picture = await still(page);
  await test.info().attach(name, { body: picture, contentType: 'image/png' });
  const outer = (await app(page).boundingBox())!;
  const box = (await grid(page).boundingBox())!;
  const ink = await page.evaluate(
    async ({ png, left, top, tall }) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      // Inside each cell, clear of the lines between them and of the
      // outline of the active one.
      return [
        [8, 94],
        [118, 114]
      ].map(([x, width]) => {
        const { data } = ctx.getImageData(left + x!, top, width!, tall);
        return Array.from({ length: tall }, (_, y) => {
          let dark = 0;
          for (let at = y * width! * 4; at < (y + 1) * width! * 4; at += 4) {
            // As dark as text is: neither a line nor a bar.
            dark += data[at]! + data[at + 1]! + data[at + 2]! < 360 ? 1 : 0;
          }
          return dark;
        });
      });
    },
    {
      png: picture.toString('base64'),
      left: Math.round(box.x - outer.x),
      top: Math.round(box.y - outer.y) + HEADER + 2,
      tall: Math.floor(box.height) - HEADER - 4
    }
  );
  return { picture, ink };
}

/** The tallest stretch of a column without text in it. */
function blank(ink: readonly number[]): number {
  let tallest = 0;
  let run = 0;
  for (const dark of ink) {
    run = dark === 0 ? run + 1 : 0;
    tallest = Math.max(tallest, run);
  }
  return tallest;
}

/** Looks, and expects a row of text everywhere one belongs: nowhere is as much as a row blank. */
async function lookForRows(page: Page, name: string): Promise<Looked> {
  const looked = await look(page, name);
  for (const ink of looked.ink) {
    expect(blank(ink), `${name}: pixels without text`).toBeLessThan(ROW);
  }
  return looked;
}

/** Where two pictures differ within the columns, or `nowhere`. */
const difference = (page: Page, one: Buffer, other: Buffer): Promise<string> =>
  page.evaluate(
    async ({ pngs, across }) => {
      const [a, b] = await Promise.all(
        pngs.map(async png => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(image, 0, 0);
          return ctx.getImageData(0, 0, across, image.height);
        })
      );
      const xs: number[] = [];
      const ys: number[] = [];
      let most = 0;
      a!.data.forEach((value, at) => {
        const by = Math.abs(value - b!.data[at]!);
        if (by > 0) {
          xs.push((at >> 2) % across);
          ys.push(Math.floor((at >> 2) / across));
          most = Math.max(most, by);
        }
      });
      const range = (all: number[]): string =>
        `${all.reduce((x, y) => Math.min(x, y))} to ${all.reduce((x, y) => Math.max(x, y))}`;
      return xs.length === 0
        ? 'nowhere'
        : `${xs.length} values, by up to ${most}, x ${range(xs)}, y ${range(ys)}, heights ${a!.height} and ${b!.height}`;
    },
    { pngs: [one.toString('base64'), other.toString('base64')], across: ACROSS }
  );

/** Expects what is drawn to be what the same rows look like drawn from nothing, on a canvas made anew. */
async function expectFresh(page: Page, name: string): Promise<void> {
  const { picture } = await look(page, name);
  for (const width of ['441px', '440px']) {
    await app(page).evaluate((element, to) => (element.style.width = to), width);
    await still(page);
  }
  const { picture: again } = await look(page, `${name}, drawn again`);
  expect(await difference(page, picture, again), `${name}: where it changed when drawn again`).toBe('nowhere');
}

/**
 * Turns the wheel a little at a time over rows that are loaded, and
 * expects the drawing to move by exactly that much each time. Far down,
 * a position that lost its last digits would move in jumps.
 */
async function creep(page: Page, by: number, name: string): Promise<void> {
  await grid(page).hover();
  let was = (await lookForRows(page, name)).ink[0]!;
  for (let turn = 1; turn <= 5; turn++) {
    await page.mouse.wheel(0, by);
    let now = was;
    // Asked again until it holds, for the glide to begin and to end.
    await expect
      .poll(
        async () => {
          now = (await lookForRows(page, `${name}, turn ${turn}`)).ink[0]!;
          return moved(was, now);
        },
        { message: `${name}, turn ${turn}: pixels moved` }
      )
      .toBe(by);
    was = now;
  }
}

/** How far up the text of a column moved, or null when it is not the same text. */
function moved(was: readonly number[], now: readonly number[]): number | null {
  const EDGE = 60;
  for (let shift = -EDGE; shift <= EDGE; shift++) {
    if (now.slice(EDGE, -EDGE).every((dark, y) => dark === was[y + EDGE + shift])) {
      return shift;
    }
  }
  return null;
}

test('ends a fast scroll on rows, after few requests', async ({ page }) => {
  test.slow();
  await lookForRows(page, 'the first rows');
  await grid(page).hover();
  for (let turn = 0; turn < 40; turn++) {
    await page.mouse.wheel(0, 20_000);
  }
  await lookForRows(page, 'after a fast scroll');
  const pieces = await settled(page);
  expect(pieces[0]).toBeGreaterThan(1000);
  expect(consecutive(pieces)).toBe(true);

  // The wheel went over hundreds of pages, and a page passed at speed is
  // not asked for.
  const requests = Number(/, (\d+) requests/.exec((await status(page).textContent())!)![1]);
  expect(requests).toBeLessThan(120);

  await expectFresh(page, 'after a fast scroll');
  await creep(page, 40, 'a slow scroll');
});

test('drags the scrollbar to the last of a million rows', async ({ page }) => {
  test.slow();
  const box = (await grid(page).boundingBox())!;
  const x = box.x + box.width - 5;
  await page.mouse.move(x, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(x, box.y + box.height / 2, { steps: 12 });
  await expect(loading(page)).toHaveCount(0);
  await lookForRows(page, 'half way');
  await page.mouse.move(x, box.y + box.height + 40, { steps: 12 });
  await page.mouse.up();
  await page.mouse.move(2, 2);

  await expect(page.getByRole('gridcell', { name: '1000000', exact: true })).toHaveCount(1);
  const pieces = await settled(page);
  expect(pieces.at(-1)).toBe(1_000_000);
  expect(consecutive(pieces)).toBe(true);
  await lookForRows(page, 'the last rows');
  await expectFresh(page, 'the last rows');
  await creep(page, -40, 'a slow scroll back up');
});

test('sorts and filters from the top', async ({ page }) => {
  test.slow();
  await grid(page).hover();
  await page.mouse.wheel(0, 60_000);
  await settled(page);

  await header(page, 'Piece').click();
  await header(page, 'Piece').click();
  await expect(page.getByRole('gridcell', { name: '1000000', exact: true })).toHaveCount(1);
  let pieces = await settled(page);
  expect(pieces[0]).toBe(1_000_000);
  expect(consecutive(pieces, -1)).toBe(true);
  await lookForRows(page, 'the last piece first');

  await page.getByRole('textbox', { name: 'Find' }).fill('Plate');
  await expect(status(page)).toHaveText(/^250000 rows/);
  pieces = await settled(page);
  expect(pieces[0]).toBe(999_999);
  expect(consecutive(pieces, -4)).toBe(true);
  expect(new Set((await rowsOf(page)).map(([, name]) => name))).toEqual(new Set(['Plate']));
  await lookForRows(page, 'only plates');

  await page.getByRole('textbox', { name: 'Find' }).fill('Teapot');
  await expect(status(page)).toHaveText(/^0 rows/);
  // The columns stay when nothing is found, over nothing at all.
  await expect(header(page, 'Count')).toHaveCount(1);
  for (const ink of (await look(page, 'no teapots')).ink) {
    expect(blank(ink)).toBe(ink.length);
  }

  await page.getByRole('textbox', { name: 'Find' }).clear();
  await expect(status(page)).toHaveText(/^1000000 rows/);
  expect((await settled(page))[0]).toBe(1_000_000);
  await lookForRows(page, 'all of them again');
});

test('edits a cell, and puts back what is refused', async ({ page }) => {
  const count = async (): Promise<string> => (await rowsOf(page))[2]![2]!;
  const cell = grid(page).locator('[role=row][aria-rowindex="4"] [role=gridcell]').last();
  expect(await count()).toBe('2');

  // In the cell, in place of what it says.
  await cell.dblclick();
  await page.getByRole('textbox', { name: 'Count' }).fill('42');
  await page.keyboard.press('Enter');
  await expect.poll(count).toBe('42');
  await settled(page);
  expect(await count()).toBe('42');

  // Over it, and drawn before the server has said no.
  await cell.click();
  await page.keyboard.type('500');
  await page.keyboard.press('Enter');
  await expect.poll(count).toBe('500');
  await expect(status(page)).toHaveText('A shelf holds 99.');
  expect(await count()).toBe('42');
  await lookForRows(page, 'a count refused');
});

test('shows bars where a load failed, and rows once it is tried again', async ({ page }) => {
  await page.getByRole('button', { name: 'Go to 500,000' }).click();
  await expect(status(page)).toHaveText('The stockroom did not answer.');
  await expect(loading(page).first()).toBeAttached();
  const failed = await look(page, 'a load that failed');
  expect(blank(failed.ink[1]!)).toBeGreaterThan(4 * ROW);

  await page.getByRole('button', { name: 'Retry' }).click();
  const pieces = await settled(page);
  expect(pieces).toContain(500_000);
  expect(consecutive(pieces)).toBe(true);
  await lookForRows(page, 'tried again');
});
