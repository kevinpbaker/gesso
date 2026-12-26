import { test, type Page } from '@playwright/test';

/** Temporary: what handing a frame to the page costs, each way it can be done. */
const WORKER = `
const draw = (ctx, i, w) => { ctx.clearRect(20, 100, w - 40, 40); ctx.fillStyle = '#123'; ctx.font = '26px monospace';
  for (let k = 0; k < 8; k++) ctx.fillText('word' + (i + k), 30 + k * 90, 130); };
let answer = null;
const shown = () => new Promise(done => { answer = done; });
onmessage = async ({ data }) => {
  if (data === 'shown') { answer?.(); return; }
  const { how, width, height, turns, canvas } = data;
  const [kind, srcWrf, copyWrf] = how.split(',');
  const src = kind === 'direct' ? canvas : new OffscreenCanvas(width, height);
  src.width = width; src.height = height;
  const ctx = src.getContext('2d', srcWrf === 'cpu' ? { willReadFrequently: true } : undefined);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
  for (let y = 40; y < height; y += 40) draw(ctx, y, width);
  let copy = null, out = null;
  const rows = { draw: [], copy: [], take: [], post: [], round: [] };
  for (let i = 0; i < turns; i++) {
    const t0 = performance.now();
    draw(ctx, i, width);
    const t1 = performance.now();
    let bitmap = null, at = [0, 0, width, height];
    let t2 = t1;
    if (kind === 'whole') {
      if (!copy) { copy = new OffscreenCanvas(width, height); out = copy.getContext('2d', copyWrf === 'cpu' ? { willReadFrequently: true } : undefined); }
      out.globalCompositeOperation = 'copy'; out.drawImage(src, 0, 0); t2 = performance.now();
      bitmap = copy.transferToImageBitmap();
    } else if (kind === 'part') {
      at = [0, 90, width, 60];
      if (!copy) { copy = new OffscreenCanvas(width, 60); out = copy.getContext('2d', copyWrf === 'cpu' ? { willReadFrequently: true } : undefined); }
      out.globalCompositeOperation = 'copy'; out.drawImage(src, 0, 90, width, 60, 0, 0, width, 60); t2 = performance.now();
      bitmap = copy.transferToImageBitmap();
    } else if (kind === 'create') {
      bitmap = await createImageBitmap(src);
    } else if (kind === 'createpart') {
      at = [0, 90, width, 60]; bitmap = await createImageBitmap(src, 0, 90, width, 60);
    } else if (kind === 'back') {
      bitmap = src.transferToImageBitmap(); t2 = performance.now(); ctx.globalCompositeOperation = 'copy'; ctx.drawImage(bitmap, 0, 0); ctx.globalCompositeOperation = 'source-over';
    }
    const t3 = performance.now();
    const wait = shown();
    if (kind === 'direct') { await new Promise(requestAnimationFrame); postMessage({ direct: true }); }
    else postMessage({ bitmap, at }, [bitmap]);
    const t4 = performance.now();
    await wait;
    const t5 = performance.now();
    rows.draw.push(t1 - t0); rows.copy.push(t2 - t1); rows.take.push(t3 - t2); rows.post.push(t4 - t3); rows.round.push(t5 - t0);
    await new Promise(r => setTimeout(r, 12));
  }
  const mid = all => all.slice(3).sort((a, b) => a - b)[(all.length - 3) >> 1];
  postMessage({ done: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, +mid(v).toFixed(1)])) });
};`;

const time = (page: Page, how: string, width: number, height: number): Promise<string> =>
  page.evaluate(
    ([code, how, width, height]) =>
      new Promise<string>(resolve => {
        const canvas = document.createElement('canvas');
        canvas.style.cssText = `position:absolute;left:0;top:0;width:${width / 2}px;height:${height / 2}px`;
        document.body.replaceChildren(canvas);
        canvas.width = width;
        canvas.height = height;
        const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
        const part = how.includes('part');
        const direct = how.startsWith('direct');
        const offscreen = direct ? canvas.transferControlToOffscreen() : undefined;
        const context = direct ? null : canvas.getContext(part ? '2d' : 'bitmaprenderer');
        const main: number[] = [];
        worker.onmessage = ({ data }) => {
          if (data.done !== undefined) {
            worker.terminate();
            main.sort((a, b) => a - b);
            resolve(JSON.stringify({ ...data.done, main: +(main[main.length >> 1] ?? 0).toFixed(1) }));
            return;
          }
          const start = performance.now();
          if (part) {
            (context as CanvasRenderingContext2D).drawImage(data.bitmap, data.at[0], data.at[1]);
            data.bitmap.close();
          } else if (!direct) {
            (context as ImageBitmapRenderingContext).transferFromImageBitmap(data.bitmap);
          }
          main.push(performance.now() - start);
          requestAnimationFrame(() => setTimeout(() => worker.postMessage('shown')));
        };
        worker.postMessage(
          { how, width, height, turns: 23, canvas: offscreen },
          offscreen === undefined ? [] : [offscreen]
        );
      }),
    [WORKER, how, width, height] as const
  );

for (const [width, height] of [
  [880, 840],
  [2560, 1440]
] as const) {
  test(`hands over ${width} by ${height}`, async ({ page, browserName }) => {
    test.setTimeout(120_000);
    await page.goto('/?example=codeeditor');
    for (const how of [
      'whole,gpu,gpu',
      'whole,gpu,cpu',
      'whole,cpu,gpu',
      'whole,cpu,cpu',
      'part,gpu,gpu',
      'part,gpu,cpu',
      'part,cpu,cpu',
      'create,gpu',
      'create,cpu',
      'createpart,gpu',
      'back,gpu',
      'back,cpu',
      'direct,gpu',
      'direct,cpu'
    ]) {
      const took = await Promise.race([
        time(page, how, width, height).catch(error => String(error).slice(0, 120)),
        new Promise<string>(done => setTimeout(() => done('timed out'), 8000))
      ]);
      console.log(`HANDS ${browserName} ${width}x${height} ${how}: ${took}`);
    }
  });
}

/** Temporary: where a key's frame goes in the editor itself. */
test('a key in the editor', async ({ page, browserName }) => {
  test.setTimeout(60_000);
  await page.goto('/?example=codeeditor');
  await page.getByRole('textbox', { name: 'discount.ts' }).waitFor();
  const box = (await page.getByRole('textbox', { name: 'discount.ts' }).boundingBox())!;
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
    wrap(globalThis, 'postMessage', () => 'postMessage');
  });
  await page.mouse.click(box.x + 100, box.y + 58);
  for (const file of ['14 lines', '100,000 lines']) {
    if (file !== '14 lines') {
      await page.getByRole('radio', { name: file }).click();
      await page.getByRole('textbox', { name: 'stock.ts' }).waitFor();
      await page.waitForTimeout(500);
      await page.mouse.click(box.x + 100, box.y + 98);
    }
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('x');
      await page.waitForTimeout(120);
    }
    await worker.evaluate(() => {
      const all = (globalThis as unknown as { spent: Record<string, number[]> }).spent;
      for (const name of Object.keys(all)) delete all[name];
    });
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('x');
      await page.waitForTimeout(120);
    }
    const rows = await worker.evaluate(() =>
      Object.entries((globalThis as unknown as { spent: Record<string, number[]> }).spent)
        .map(([name, all]) => ({ name, n: all.length, ms: all.reduce((a, b) => a + b, 0), most: Math.max(...all) }))
        .sort((a, b) => b.ms - a.ms)
        .slice(0, 9)
        .map(({ name, n, ms, most }) => `${name}: ${n}x ${ms.toFixed(0)} ms, most ${most.toFixed(1)}`)
    );
    for (const row of rows) console.log(`KEYS ${browserName} ${file} ${row}`);
  }
});
