import type { Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

/** Temporary: prints what the editor looks like in each engine to the job's log, to be looked at. Not to be merged. */
test('pictures of the code editor', async ({ page, browserName }) => {
  const show = async (name: string): Promise<void> => {
    await page.waitForTimeout(400);
    const data = (
      await page.screenshot({
        type: 'jpeg',
        quality: 70,
        clip: { x: 30, y: 30, width: 460, height: 440 },
        scale: 'css'
      })
    ).toString('base64');
    for (let i = 0; i * 30_000 < data.length; i++) {
      console.log(`PIC ${browserName}-${name} ${i} ${data.slice(i * 30_000, (i + 1) * 30_000)} END`);
    }
  };
  await page.goto('/?example=codeeditor');
  const editor = page.getByRole('textbox', { name: 'discount.ts' });
  await expect(editor).toBeVisible();
  const box = (await editor.boundingBox())!;
  await show('open');
  await page.mouse.click(box.x + 49, box.y + 98);
  await page.keyboard.press('End');
  await page.keyboard.type(' // 日本語 é 🙂 abc');
  await page.keyboard.press('Shift+ArrowUp');
  await show('typed');
  console.log(
    `TYPED ${browserName} ` +
      (await page.evaluate(() => JSON.stringify((document.activeElement as HTMLTextAreaElement).value.split('\n')[4])))
  );
  await page.getByRole('checkbox', { name: 'Wrap lines' }).click();
  await show('wrapped');
  await page.getByRole('radio', { name: '100,000 lines' }).click();
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.wheel(0, 700_000);
  await show('long');
});

interface Took {
  /** From a key's event on the page to the page hearing that the frame it made is drawn. */
  readonly key: number;
  /** The worker's own time for that frame, and for one of a scroll. */
  readonly frame: number;
  readonly scroll: number;
  readonly phases: object;
  readonly all: string;
}

const middle = (all: number[]): number => all.sort((a, b) => a - b)[all.length >> 1];

/** What typing and scrolling take where the caret is. */
async function measure(page: Page, box: { x: number; y: number }, keyed = true): Promise<Took> {
  type Measured = Window & { frames: { ms: number; at: number; phases: object }[]; keys: number[] };
  await page.evaluate(() => {
    const shared = window as unknown as Measured;
    shared.keys = [];
    window.addEventListener('keydown', () => shared.keys.push(performance.now()), { capture: true });
  });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('x');
    await page.waitForTimeout(50);
  }
  const typed = await page.evaluate(() => {
    const { frames, keys } = window as unknown as Measured;
    const answers = keys.flatMap(key => {
      const first = frames.find(frame => frame.at > key);
      return first === undefined ? [] : [{ key: first.at - key, frame: first.ms, phases: first.phases }];
    });
    frames.length = 0;
    return answers;
  });
  if (keyed) expect(typed.length).toBeGreaterThan(30);
  await page.mouse.move(box.x + 200, box.y + 200);
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, i % 20 < 10 ? 90 : -90);
    await page.waitForTimeout(16);
  }
  const scrolled = await page.evaluate(() => (window as unknown as Measured).frames.map(frame => frame.ms));
  return {
    key: middle(typed.map(one => one.key)),
    frame: middle(typed.map(one => one.frame)),
    scroll: middle(scrolled),
    phases: typed[typed.length >> 1]?.phases ?? {},
    all: scrolled.map(ms => Math.round(ms)).join(' ')
  };
}

/** Temporary: how long a key and a scroll take, with a list and the short file to hold them against. */
for (const turn of [1, 2]) {
  test(`measured, turn ${turn}`, async ({ page, browserName }) => {
    const say = (what: string, took: Partial<Took>): void => {
      const { key = 0, frame = 0, scroll = 0 } = took;

      console.log(
        `WHERE ${browserName} ${turn} ${what}: a key ${key.toFixed(1)} ms to its frame, the frame ${frame.toFixed(1)}; a scroll's frame ${scroll.toFixed(1)}; scrolls ${took.all}`
      );
    };
    await page.goto('/?example=codeeditor&frames');
    const editor = page.getByRole('textbox', { name: 'discount.ts' });
    await expect(editor).toBeVisible();
    const box = (await editor.boundingBox())!;
    await page.mouse.click(box.x + 100, box.y + 58);
    await page.waitForTimeout(500);
    say('14 lines', await measure(page, box));
    await page.getByRole('radio', { name: '100,000 lines' }).click();
    await page.waitForTimeout(1000);
    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.wheel(0, 1_000_000);
    await page.waitForTimeout(1500);
    await page.mouse.click(box.x + 100, box.y + 98);
    await page.waitForTimeout(500);
    say('100,000 lines', await measure(page, box));
    await page.goto('/?example=form&frames');
    const field = page.getByRole('textbox', { name: 'Work email' });
    await expect(field).toBeVisible();
    const at = (await field.boundingBox())!;
    await page.mouse.click(at.x + 20, at.y + 20);
    await page.waitForTimeout(500);
    say('a plain text field', await measure(page, at));
    await page.goto('/?example=lazylist&frames');
    await page.waitForTimeout(1000);
    say('a list', await measure(page, { x: 10, y: 10 }, false));
  });
}
