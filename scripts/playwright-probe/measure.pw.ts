import type { Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

/** Throwaway: what the canvas shows on every frame while a million rows are scrolled fast. */
type Kind = 'text' | 'bars' | 'blank';
interface Frame {
  t: number;
  kind: Kind;
  sum: number;
}

const status = (page: Page) => page.getByRole('status');
const grid = (page: Page) => page.getByRole('grid', { name: 'Pieces' });
const loading = (page: Page) => page.getByRole('gridcell', { name: 'Loading' });

test.beforeEach(async ({ page }) => {
  await page.goto('/?rows');
  await expect(status(page)).toHaveText(/^1000000 rows, /);
  const box = (await grid(page).boundingBox())!;
  await page.evaluate(
    ({ left, top, tall }) => {
      const all = [...document.querySelectorAll<HTMLCanvasElement>('#app canvas')];
      const canvas = all.sort((a, b) => b.width * b.height - a.width * a.height)[0]!;
      const at = canvas.getBoundingClientRect();
      const scale = canvas.width / at.width;
      const W = 114;
      const small = document.createElement('canvas');
      small.width = W;
      small.height = tall;
      const ctx = small.getContext('2d', { willReadFrequently: true })!;
      const frames: { t: number; kind: string; sum: number }[] = [];
      const w = window as unknown as { frames: typeof frames; canvases: number; sampling: boolean };
      w.frames = frames;
      w.canvases = all.length;
      const look = (t: number): void => {
        ctx.clearRect(0, 0, W, tall);
        ctx.drawImage(
          canvas,
          (left + 118 - at.left) * scale,
          (top - at.top) * scale,
          W * scale,
          tall * scale,
          0,
          0,
          W,
          tall
        );
        const { data } = ctx.getImageData(0, 0, W, tall);
        let dark = 0;
        let any = 0;
        let mostDark = 0;
        let mostAny = 0;
        let sum = 0;
        for (let y = 0; y < tall; y++) {
          let isDark = false;
          let low = 765;
          let high = 0;
          for (let x = 0; x < W; x++) {
            const p = (y * W + x) * 4;
            const v = data[p]! + data[p + 1]! + data[p + 2]!;
            if (v < 360) isDark = true;
            if (v < low) low = v;
            if (v > high) high = v;
            sum = (sum * 31 + v) | 0;
          }
          dark = isDark ? 0 : dark + 1;
          any = high - low > 9 ? 0 : any + 1;
          mostDark = Math.max(mostDark, dark);
          mostAny = Math.max(mostAny, any);
        }
        frames.push({ t, kind: mostDark < 34 ? 'text' : mostAny < 34 ? 'bars' : 'blank', sum });
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    },
    { left: box.x, top: box.y + 34, tall: Math.floor(box.height) - 36 }
  );
});

const now = (page: Page) => page.evaluate(() => performance.now());

/** Says what was on screen from `from` on, and how long after `end` it became rows for good. */
async function say(page: Page, name: string, from: number, end: number): Promise<void> {
  await expect(status(page)).toHaveText(/rows, \d+ requests$/);
  await expect(loading(page)).toHaveCount(0);
  await page.waitForTimeout(800);
  const { frames, canvases } = await page.evaluate(() => {
    const w = window as unknown as { frames: Frame[]; canvases: number };
    return { frames: w.frames, canvases: w.canvases };
  });
  const seen = frames.filter(frame => frame.t >= from);
  const longest = { text: 0, bars: 0, blank: 0 };
  const total = { text: 0, bars: 0, blank: 0 };
  let start = seen[0]!.t;
  let gap = 0;
  let moved = from;
  let bad = from;
  seen.forEach((frame, i) => {
    const next = seen[i + 1];
    if (next === undefined) return;
    gap = Math.max(gap, next.t - frame.t);
    total[frame.kind] += next.t - frame.t;
    if (next.sum !== frame.sum) moved = next.t;
    if (next.kind !== 'text') bad = next.t;
    if (next.kind !== frame.kind) {
      longest[frame.kind] = Math.max(longest[frame.kind], next.t - start);
      start = next.t;
    }
  });
  const ms = (value: number): string => String(Math.round(value));
  console.log(
    `MEASURE ${test.info().project.name} | ${name} | input ${ms(end - from)} | after it: moved ${ms(moved - end)} rows ${ms(bad - end)} | longest blank ${ms(longest.blank)} bars ${ms(longest.bars)} | all blank ${ms(total.blank)} bars ${ms(total.bars)} text ${ms(total.text)} | frames ${seen.length} worst gap ${ms(gap)} | canvases ${canvases} | ${await status(page).textContent()}`
  );
}

test('wheel, as the test turns it', async ({ page }) => {
  await grid(page).hover();
  const from = await now(page);
  for (let turn = 0; turn < 40; turn++) {
    await page.mouse.wheel(0, 20_000);
  }
  await say(page, 'wheel 40 x 20000', from, await now(page));
});

test('a flick, as a trackpad sends it', async ({ page }) => {
  // Dispatched in the page, a step a frame, so the pace is the page's.
  await grid(page).hover();
  const box = (await grid(page).boundingBox())!;
  const from = await now(page);
  await page.evaluate(
    async ({ x, y }) => {
      const target = document.elementFromPoint(x, y)!;
      for (let step = 0; step < 150; step++) {
        const deltaY = Math.round(900 * Math.sin((Math.PI * (step + 1)) / 151));
        target.dispatchEvent(
          new WheelEvent('wheel', { deltaY, clientX: x, clientY: y, bubbles: true, cancelable: true })
        );
        await new Promise(done => requestAnimationFrame(done));
      }
    },
    { x: box.x + 150, y: box.y + 150 }
  );
  await say(page, 'flick 150 frames', from, await now(page));
});

test('the scrollbar, half way and to the end', async ({ page }) => {
  const box = (await grid(page).boundingBox())!;
  const x = box.x + box.width - 5;
  await page.mouse.move(x, box.y + 12);
  await page.mouse.down();
  const from = await now(page);
  await page.mouse.move(x, box.y + box.height / 2, { steps: 12 });
  const end = await now(page);
  // What the test does next, step by step.
  await expect(loading(page)).toHaveCount(0);
  const counted = await now(page);
  let before = await page.locator('#app').screenshot({ scale: 'css' });
  let shots = 1;
  for (;;) {
    await page.waitForTimeout(150);
    const next = await page.locator('#app').screenshot({ scale: 'css' });
    shots++;
    if (next.equals(before)) break;
    before = next;
  }
  const stilled = await now(page);
  const kind = await page.evaluate(() => (window as unknown as { frames: Frame[] }).frames.at(-1)!.kind);
  const text = await status(page).textContent();
  const left = await loading(page).count();
  console.log(
    `REPLAY ${test.info().project.name} | none loading at ${Math.round(counted - end)}, still at ${Math.round(stilled - end)} after ${shots} shots: ${kind}, ${left} loading, ${text}`
  );
  await say(page, 'scrollbar half way', from, end);
  const again = await now(page);
  await page.mouse.move(x, box.y + box.height + 40, { steps: 12 });
  await say(page, 'scrollbar to the end', again, await now(page));
  await page.mouse.up();
});
