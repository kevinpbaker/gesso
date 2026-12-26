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

/** Temporary: which canvas calls a frame of the long file spends its time in. */
test('where a frame goes', async ({ page, browserName }) => {
  await page.goto('/?example=codeeditor&frames');
  const editor = page.getByRole('textbox', { name: 'discount.ts' });
  await expect(editor).toBeVisible();
  const box = (await editor.boundingBox())!;
  const worker = page.workers()[0];
  await worker.evaluate(() => {
    type Row = { calls: number; ms: number; most: number; args: string };
    const spent: Record<string, Row> = {};
    Object.assign(globalThis, { spent });
    const note = (name: string, ms: number, args: unknown[]): void => {
      const row = (spent[name] ??= { calls: 0, ms: 0, most: 0, args: '' });
      row.calls++;
      row.ms += ms;
      if (ms > row.most) {
        row.most = ms;
        row.args = args
          .map(one =>
            typeof one === 'object' && one !== null
              ? `${one.constructor.name} ${(one as { width?: number }).width}x${(one as { height?: number }).height}`
              : String(one)
          )
          .join(', ')
          .slice(0, 120);
      }
    };
    const proto = OffscreenCanvasRenderingContext2D.prototype as unknown as Record<string, unknown>;
    for (const name of Object.getOwnPropertyNames(proto)) {
      const own = Object.getOwnPropertyDescriptor(proto, name)!;
      if (typeof own.value === 'function' && name !== 'constructor') {
        proto[name] = function (this: unknown, ...args: unknown[]) {
          const start = performance.now();
          const answer = (own.value as (...args: unknown[]) => unknown).apply(this, args);
          note(name, performance.now() - start, args);
          return answer;
        };
      } else if (own.set !== undefined) {
        Object.defineProperty(proto, name, {
          ...own,
          set(this: unknown, value: unknown) {
            const start = performance.now();
            own.set!.call(this, value);
            note(`set ${name}`, performance.now() - start, [value]);
          }
        });
      }
    }
    for (const name of ['width', 'height']) {
      const own = Object.getOwnPropertyDescriptor(OffscreenCanvas.prototype, name)!;
      Object.defineProperty(OffscreenCanvas.prototype, name, {
        ...own,
        set(this: OffscreenCanvas, value: number) {
          const start = performance.now();
          own.set!.call(this, value);
          note(`canvas ${name}`, performance.now() - start, [value]);
        }
      });
    }
  });
  const report = async (what: string): Promise<void> => {
    const rows = await worker.evaluate(() => {
      const all = (
        globalThis as unknown as { spent: Record<string, { calls: number; ms: number; most: number; args: string }> }
      ).spent;
      const text = Object.entries(all)
        .sort((a, b) => b[1].ms - a[1].ms)
        .slice(0, 9)
        .map(
          ([name, row]) => `${name} ${row.calls}x ${row.ms.toFixed(1)}ms, most ${row.most.toFixed(1)} (${row.args})`
        );
      for (const name of Object.keys(all)) delete all[name];
      return text;
    });
    const frames = await page.evaluate(() => {
      const all = (window as unknown as { frames: { ms: number }[] }).frames;
      const text = `${all.length} frames, ${all.reduce((sum, one) => sum + one.ms, 0).toFixed(0)} ms, most ${Math.max(...all.map(one => one.ms)).toFixed(0)}`;
      all.length = 0;
      return text;
    });
    console.log(`WHERE ${browserName} ${what}: ${frames}`);
    for (const row of rows) console.log(`WHERE ${browserName}      ${row}`);
  };
  const act = async (what: string): Promise<void> => {
    await report(`${what}, before`);
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('x');
      await page.waitForTimeout(50);
    }
    await report(`${what}, 20 keys`);
    for (let i = 0; i < 40; i++) {
      await page.mouse.wheel(0, i % 20 < 10 ? 90 : -90);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(300);
    await report(`${what}, a scroll`);
  };
  await page.mouse.click(box.x + 100, box.y + 58);
  await page.waitForTimeout(300);
  await act('short');
  await page.getByRole('radio', { name: '100,000 lines' }).click();
  await expect(page.getByRole('textbox', { name: 'stock.ts' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.mouse.click(box.x + 100, box.y + 98);
  await page.waitForTimeout(300);
  await act('long, at the top');
  await page.mouse.wheel(0, 1_000_000);
  await page.waitForTimeout(500);
  await page.mouse.click(box.x + 100, box.y + 98);
  await page.waitForTimeout(500);
  await act('long, in the middle');
});
