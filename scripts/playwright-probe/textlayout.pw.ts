import type { Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';
import { PARAGRAPHS } from './paragraphs.ts';

/**
 * Tab stops and hyphens as they are drawn in the three engines, beside
 * the browser's own drawing of the same text in the same font. The
 * fixtures (`packages/core/src/layout/textConformance`) hold the layout
 * to Chrome's numbers; this holds what is on the canvas to each engine.
 */

/** The narrowest gap that counts as one: wider than a space, so what is found starts at a tab stop or a line's edge. */
const GAP = 9;
const LINE = 24;

/** On each line of a picture, where every stretch of text in it starts and ends. */
const stretches = (page: Page, png: Buffer): Promise<number[][][]> =>
  page.evaluate(
    async ({ png, gap, line }) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const lines: number[][][] = [];
      for (let top = 0; top + line <= image.height; top += line) {
        const { data } = ctx.getImageData(0, top, image.width, line);
        const found: number[][] = [];
        for (let x = 0; x < image.width; x++) {
          let dark = false;
          for (let y = 0; y < line && !dark; y++) {
            const at = (y * image.width + x) * 4;
            dark = data[at]! + data[at + 1]! + data[at + 2]! < 500;
          }
          const last = found.at(-1);
          if (dark && last !== undefined && x - last[1]! <= gap) {
            last[1] = x;
          } else if (dark) {
            found.push([x, x]);
          }
        }
        lines.push(found);
      }
      return lines;
    },
    { png: png.toString('base64'), gap: GAP, line: LINE }
  );

test('draws tabs and soft hyphens where the browser does', async ({ page }) => {
  await page.goto('/?textlayout');
  await expect(page.getByText('Eine Stein')).toBeAttached();
  const app = (await page.locator('#app').boundingBox())!;
  // The browser's own, on a white page of its own over the app's place.
  await page.evaluate(paragraphs => {
    const own = document.createElement('div');
    own.id = 'own';
    own.style.cssText = 'position: absolute; left: 520px; top: 40px; width: 440px; height: 420px; background: #fff';
    for (const { text, width, height, tabSize, hyphens, textAlign } of paragraphs) {
      const paragraph = document.createElement('div');
      paragraph.lang = 'de';
      paragraph.textContent = text;
      paragraph.style.cssText = `width: ${width}px; height: ${height}px; font: 16px/24px sans-serif; white-space: pre-wrap; color: #000; tab-size: ${tabSize ?? 8}; -webkit-hyphens: ${hyphens ?? 'manual'}; hyphens: ${hyphens ?? 'manual'}; text-align: ${textAlign ?? 'left'}`;
      own.append(paragraph);
    }
    document.body.append(own);
  }, PARAGRAPHS);

  let top = 0;
  for (const { name, height } of PARAGRAPHS) {
    const shot = async (left: number, from: string): Promise<number[][][]> => {
      const png = await page.screenshot({
        clip: { x: left, y: app.y + top, width: 440, height },
        scale: 'css'
      });
      await test.info().attach(`${name}, ${from}`, { body: png, contentType: 'image/png' });
      return stretches(page, png);
    };
    const browser = await shot(520, 'by the browser');
    const gesso = await shot(app.x, 'by Gesso');
    const found = `${name}: Gesso ${JSON.stringify(gesso)}, the browser ${JSON.stringify(browser)}`;
    expect(browser.flat().length, found).toBeGreaterThan(1);
    expect(
      gesso.map(line => line.length),
      found
    ).toEqual(browser.map(line => line.length));
    // An edge may smooth the other way.
    gesso.flat(2).forEach((x, at) => expect(Math.abs(x - browser.flat(2)[at]!), found).toBeLessThanOrEqual(1.5));
    top += height;
  }
});

test('hyphenates each language once it has loaded, and gives a screen reader the text as it was written', async ({
  page
}) => {
  const loaded: string[] = [];
  page.on('request', request => {
    const file = /hyphenation\/([a-z-]+)\.ts/.exec(request.url());
    if (file !== null) {
      loaded.push(file[1]!);
    }
  });
  await page.goto('/?example=hyphenation');
  const german = page.getByText(/^Unsere Steinzeugschalen sind spülmaschinenfest/);
  const english = page.getByText(/^Every stoneware bowl is dishwasher-safe/);
  const heights = async () => [(await german.boundingBox())!.height, (await english.boundingBox())!.height];

  await expect(german).toBeAttached();
  await page.getByRole('switch', { name: 'Hyphenate' }).click();
  await expect(page.getByRole('switch', { name: 'Hyphenate' })).not.toBeChecked();
  const whole = await heights();
  await page.getByRole('switch', { name: 'Hyphenate' }).click();
  await expect.poll(async () => (await heights())[0]).toBeLessThan(whole[0]!);
  await expect.poll(async () => (await heights())[1]).toBeLessThan(whole[1]!);
  // Neither of the other six.
  expect(loaded.filter(name => name !== 'hyphenator').toSorted()).toEqual(['de', 'en-us']);
});
