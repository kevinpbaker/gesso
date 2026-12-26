import type { Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

const status = (page: Page) => page.getByRole('status');
const grid = (page: Page) => page.getByRole('grid', { name: 'Pieces' });
const loading = (page: Page) => page.getByRole('gridcell', { name: 'Loading' });

/** Per 28 px of the Name column: T for dark text, b for something paler, . for nothing. */
async function bands(page: Page, how: 'screenshot' | 'canvas'): Promise<string> {
  const png = how === 'screenshot' ? (await page.locator('#app').screenshot({ scale: 'css' })).toString('base64') : '';
  const box = (await grid(page).boundingBox())!;
  const outer = (await page.locator('#app').boundingBox())!;
  return page.evaluate(
    async ({ png, x, y, tall }) => {
      let source: CanvasImageSource;
      let scale = 1;
      if (png !== '') {
        source = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      } else {
        const canvas = document.querySelector<HTMLCanvasElement>('#app canvas')!;
        scale = canvas.width / canvas.getBoundingClientRect().width;
        source = canvas;
      }
      const small = document.createElement('canvas');
      small.width = 114;
      small.height = tall;
      const ctx = small.getContext('2d')!;
      ctx.drawImage(source, x * scale, y * scale, 114 * scale, tall * scale, 0, 0, 114, tall);
      const { data } = ctx.getImageData(0, 0, 114, tall);
      let out = '';
      for (let top = 0; top < tall; top += 14) {
        let kind = '.';
        for (let row = top; row < Math.min(tall, top + 14); row++) {
          let low = 765;
          let high = 0;
          for (let at = row * 114 * 4; at < (row + 1) * 114 * 4; at += 4) {
            const v = data[at]! + data[at + 1]! + data[at + 2]!;
            low = Math.min(low, v);
            high = Math.max(high, v);
          }
          if (low < 360) kind = 'T';
          else if (high - low > 9 && kind === '.') kind = 'b';
        }
        out += kind;
      }
      return out;
    },
    { png, x: box.x - outer.x + 118, y: box.y - outer.y + 34, tall: Math.floor(box.height) - 36 }
  );
}

test('the end, with the button still down', async ({ page }) => {
  await page.goto('/?rows');
  await expect(status(page)).toHaveText(/^1000000 rows, /);
  const box = (await grid(page).boundingBox())!;
  const x = box.x + box.width - 5;
  const say = async (name: string): Promise<void> => {
    await expect(status(page)).toHaveText(/rows, \d+ requests$/);
    await expect(loading(page)).toHaveCount(0);
    await page.waitForTimeout(700);
    const names = await grid(page).evaluate(all =>
      [...all.querySelectorAll('[role=gridcell]')]
        .map(cell => cell.getAttribute('aria-label'))
        .filter((_, at) => at % 3 === 0)
    );
    console.log(
      `LAST ${test.info().project.name} | ${name} | screen ${await bands(page, 'screenshot')} | canvas ${await bands(page, 'canvas')} | ${names[0]} to ${names.at(-1)} (${names.length}) | ${await status(page).textContent()}`
    );
  };
  await say('start');
  await page.mouse.move(x, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(x, box.y + box.height / 2, { steps: 12 });
  await say('half way');
  await page.mouse.move(x, box.y + box.height + 40, { steps: 12 });
  await say('end, button down');
  await page.mouse.up();
  await say('end, button up');
  await page.mouse.move(2, 2);
  await say('end, pointer away');
  await page.mouse.move(box.x + 150, box.y + 150);
  await say('end, pointer on a row');
  await page.mouse.move(2, 2);
  await grid(page).hover();
  for (let turn = 0; turn < 40; turn++) {
    await page.mouse.wheel(0, -20_000);
  }
  await page.waitForTimeout(1500);
  await say('after a wheel');
});
