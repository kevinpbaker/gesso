import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

/** Temporary: prints what the editor looks like in each engine to the job's log, to be looked at. Not to be merged. */
test('pictures of the code editor', async ({ page, browserName }) => {
  const show = async (name: string): Promise<void> => {
    await page.waitForTimeout(400);
    const data = (
      await page.screenshot({ type: 'jpeg', quality: 70, clip: { x: 30, y: 30, width: 460, height: 440 } })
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
  await page.getByRole('checkbox', { name: 'Wrap lines' }).click();
  await show('wrapped');
  await page.getByRole('radio', { name: '100,000 lines' }).click();
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.wheel(0, 700_000);
  await show('long');
});
