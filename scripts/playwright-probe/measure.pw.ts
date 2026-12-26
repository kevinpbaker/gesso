import type { Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

/** Temporary: what handing a frame to the page costs, on the GPU and on the processor. */
const WORKER = `
const light = (ctx, i, w) => { ctx.clearRect(20, 100, w - 40, 40); ctx.fillStyle = '#123'; ctx.font = '26px monospace';
  for (let k = 0; k < 8; k++) ctx.fillText('word' + (i + k), 30 + k * 90, 130); };
const heavy = (ctx, i, w, h) => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#123'; ctx.font = '26px monospace';
  for (let y = 40; y < h; y += 40) for (let k = 0; k < w / 100; k++) ctx.fillText('word' + ((i + k + y) % 50), 30 + k * 100, y); };
let answer = null;
const shown = () => new Promise(done => { answer = done; });
onmessage = async ({ data }) => {
  if (data === 'shown') { answer?.(); return; }
  const { how, width, height, turns } = data;
  const [load, place] = how.split(',');
  const settings = place === 'cpu' ? { willReadFrequently: true } : undefined;
  const src = new OffscreenCanvas(width, height), copy = new OffscreenCanvas(width, height);
  const ctx = src.getContext('2d', settings), out = copy.getContext('2d', settings);
  const rows = { draw: [], copy: [], take: [], round: [] };
  for (let i = 0; i < turns; i++) {
    const t0 = performance.now();
    (load === 'heavy' ? heavy : light)(ctx, i, width, height);
    const t1 = performance.now();
    out.globalCompositeOperation = 'copy'; out.drawImage(src, 0, 0); const t2 = performance.now();
    const bitmap = copy.transferToImageBitmap();
    const t3 = performance.now();
    const wait = shown();
    postMessage({ bitmap }, [bitmap]);
    await wait;
    rows.draw.push(t1 - t0); rows.copy.push(t2 - t1); rows.take.push(t3 - t2); rows.round.push(performance.now() - t0);
    await new Promise(r => setTimeout(r, 12));
  }
  const mid = all => all.slice(3).sort((a, b) => a - b)[(all.length - 3) >> 1];
  postMessage({ done: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, +mid(v).toFixed(1)])), first: +(rows.draw[0] + rows.copy[0] + rows.take[0]).toFixed(1) });
};`;

const time = (page: Page, how: string, width: number, height: number): Promise<string> =>
  page.evaluate(
    ([code, how, width, height]) =>
      new Promise<string>(resolve => {
        const canvas = document.createElement('canvas');
        canvas.style.cssText = `position:absolute;left:0;top:0;width:${width / 2}px;height:${height / 2}px`;
        document.body.replaceChildren(canvas);
        const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
        const context = canvas.getContext('bitmaprenderer')!;
        worker.onmessage = ({ data }) => {
          if (data.done !== undefined) {
            worker.terminate();
            resolve(JSON.stringify({ ...data.done, first: data.first }));
            return;
          }
          context.transferFromImageBitmap(data.bitmap);
          requestAnimationFrame(() => setTimeout(() => worker.postMessage('shown')));
        };
        worker.postMessage({ how, width, height, turns: 15 });
      }),
    [WORKER, how, width, height] as const
  );

test('hands over', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await page.goto('/?example=codeeditor');
  for (const [width, height] of [
    [512, 512],
    [880, 840],
    [2560, 1440]
  ] as const) {
    for (const how of ['light,gpu', 'light,cpu', 'heavy,gpu', 'heavy,cpu']) {
      const took = await Promise.race([
        time(page, how, width, height).catch(error => String(error).slice(0, 120)),
        new Promise<string>(done => setTimeout(() => done('timed out'), 9000))
      ]);
      console.log(`HANDS ${process.platform} ${browserName} ${width}x${height} ${how}: ${took}`);
    }
  }
});

/** Temporary: where a key's frame goes in the editor itself. */
test('a key in the editor', async ({ page, browserName }) => {
  test.setTimeout(60_000);
  page.on('console', message => message.text().startsWith('PROBE') && console.log(browserName, message.text()));
  await page.goto('/?example=codeeditor');
  const editor = page.getByRole('textbox', { name: 'discount.ts' });
  await expect(editor).toContainText('import');
  const box = (await editor.boundingBox())!;
  const worker = page.workers()[0];
  await worker.evaluate(() => {
    const spent: Record<string, number[]> = {};
    Object.assign(globalThis, { spent });
    const wrap = (proto: object, name: string, key: (self: unknown, args: unknown[]) => string): void => {
      const own = (proto as Record<string, (...args: unknown[]) => unknown>)[name];
      (proto as Record<string, unknown>)[name] = function (this: unknown, ...args: unknown[]) {
        const start = performance.now();
        const answer = own.apply(this, args);
        (spent[key(this, args)] ??= []).push(performance.now() - start);
        return answer;
      };
    };
    wrap(OffscreenCanvas.prototype, 'transferToImageBitmap', self => {
      const { width, height } = self as OffscreenCanvas;
      return `take ${width}x${height}`;
    });
    wrap(OffscreenCanvasRenderingContext2D.prototype, 'drawImage', (self, args) => {
      const { width, height } = args[0] as OffscreenCanvas;
      const onto = (self as OffscreenCanvasRenderingContext2D).canvas;
      return `drawImage ${width}x${height} onto ${onto.width}x${onto.height}`;
    });
    wrap(OffscreenCanvasRenderingContext2D.prototype, 'fillText', self => {
      const onto = (self as OffscreenCanvasRenderingContext2D).canvas;
      return `fillText onto ${onto.width}x${onto.height}`;
    });
    wrap(OffscreenCanvasRenderingContext2D.prototype, 'getImageData', () => 'getImageData');
  });
  await page.mouse.click(box.x + 200, box.y + 58);
  const report = async (what: string): Promise<void> => {
    const rows = await worker.evaluate(() => {
      const all = (globalThis as unknown as { spent: Record<string, number[]> }).spent;
      const text = Object.entries(all)
        .map(([name, each]) => ({ name, n: each.length, ms: each.reduce((a, b) => a + b, 0), most: Math.max(...each) }))
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 6)
        .map(({ name, n, ms, most }) => `${name}: ${n}x ${ms.toFixed(0)} ms, most ${most.toFixed(1)}`);
      for (const name of Object.keys(all)) delete all[name];
      return text;
    });
    for (const row of rows) console.log(`KEYS ${process.platform} ${browserName} ${what} ${row}`);
  };
  for (const file of ['14 lines', '100,000 lines']) {
    if (file !== '14 lines') {
      await page.getByRole('radio', { name: file }).click();
      await expect(page.getByRole('textbox', { name: 'stock.ts' })).toBeAttached();
      await page.waitForTimeout(500);
      await page.mouse.click(box.x + 200, box.y + 98);
    }
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('x');
      await page.waitForTimeout(100);
    }
    await report(`${file} before`);
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('x');
      await page.waitForTimeout(100);
    }
    await report(`${file}, 20 keys`);
    await page.mouse.move(box.x + 200, box.y + 200);
    for (let i = 0; i < 20; i++) {
      await page.mouse.wheel(0, 90);
      await page.waitForTimeout(100);
    }
    await report(`${file}, 20 scrolls`);
  }
});
