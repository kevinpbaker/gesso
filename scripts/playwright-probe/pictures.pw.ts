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

/** Temporary: which of a space's and an inserted character's events each kind of field hears. */
test('a space before an inserted character', async ({ page, browserName }) => {
  const log = (name: string, what: string): void => console.log(`SPACE ${browserName} ${name}: ${what}`);
  const listen = () =>
    page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { seen });
      for (const type of ['keydown', 'beforeinput', 'input', 'compositionstart', 'compositionend', 'keyup']) {
        document.addEventListener(
          type,
          event =>
            seen.push(
              `${type}(${(event as InputEvent).inputType ?? ''} ${(event as InputEvent).data ?? (event as KeyboardEvent).key ?? ''}|${(event.target as HTMLTextAreaElement).selectionStart}-${(event.target as HTMLTextAreaElement).selectionEnd})`
            ),
          { capture: true }
        );
      }
    });
  const read = () =>
    page.evaluate(() =>
      JSON.stringify([
        (document.activeElement as HTMLTextAreaElement).value?.slice(0, 120),
        (window as unknown as { seen: string[] }).seen
      ])
    );
  await page.goto('/?example=codeeditor');
  const editor = page.getByRole('textbox', { name: 'discount.ts' });
  await expect(editor).toBeVisible();
  const box = (await editor.boundingBox())!;
  await page.mouse.click(box.x + 49, box.y + 38);
  await page.waitForTimeout(300);
  await listen();
  await page.keyboard.type('a 日 é b');
  await page.waitForTimeout(300);
  log('code editor', await read());
  await page.goto('/?example=browsertests');
  await page.getByRole('textbox', { name: 'Your name' }).click();
  await page.waitForTimeout(300);
  await listen();
  await page.keyboard.type('a 日 é b');
  await page.waitForTimeout(300);
  log('text field', await read());
  await page.evaluate(() => {
    document.body.innerHTML = '<textarea></textarea>';
    document.querySelector('textarea')!.focus();
  });
  await listen();
  await page.keyboard.type('a 日 é b');
  log('plain textarea', await read());
});
