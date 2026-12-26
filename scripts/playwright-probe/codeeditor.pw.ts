import { test as plain, type Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

/**
 * `CodeEditor` with a real browser's keyboard, pointer, clipboard and
 * composition events, in the three engines: what a test with no browser
 * cannot say of it. The specs beside the component say the rest.
 */

/** The text the browser's own field holds while the editor has focus: the lines about the caret. */
const field = (page: Page): Promise<{ text: string; selected: string }> =>
  page.evaluate(() => {
    const at = document.activeElement as HTMLTextAreaElement;
    return { text: at.value, selected: at.value.slice(at.selectionStart, at.selectionEnd) };
  });
const text = async (page: Page): Promise<string> => (await field(page)).text;
const selected = async (page: Page): Promise<string> => (await field(page)).selected;

/** The key the app's shortcuts go by, which follows the browser's user agent and not the machine it runs on. */
const appKey = (page: Page): Promise<string> =>
  page.evaluate(() => (/Mac/.test(navigator.userAgent) ? 'Meta' : 'Control'));

const FIRST = { 'discount.ts': 'import { formatMoney', 'shop.json': '"name": "Juniper"', 'stock.ts': 'Generated from' };

/** Opens the example and one of its files, and puts the caret at its start with a press. */
async function open(page: Page, file: keyof typeof FIRST = 'discount.ts'): Promise<{ x: number; y: number }> {
  await page.goto('/?example=codeeditor');
  await page.getByRole('radio', { name: file === 'stock.ts' ? '100,000 lines' : file }).click();
  const editor = page.getByRole('textbox', { name: file });
  // Before it has focus, the lines about its caret are the element's own text.
  await expect(editor).toContainText(FIRST[file]);
  const box = (await editor.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + 18);
  await expect(page.locator('textarea:focus')).toBeAttached();
  await page.keyboard.press('Home');
  await expect(page.getByText('Line 1, column 1')).toBeVisible();
  return box;
}

test('types, selects, undoes and goes on after Tab', async ({ page }) => {
  await open(page);
  const mod = await appKey(page);

  await page.keyboard.type('let a = 1;');
  await page.keyboard.press('Enter');
  await expect.poll(() => text(page)).toContain('let a = 1;\nimport');
  await expect(page.getByText('Line 2, column 1')).toBeVisible();

  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => selected(page)).toBe('let');
  await page.keyboard.type('const');
  await expect.poll(() => text(page)).toContain('const a = 1;');

  await page.keyboard.press(`${mod}+/`);
  await expect.poll(() => text(page)).toContain('// const a = 1;');
  await page.keyboard.press(`${mod}+z`);
  await expect.poll(() => text(page)).toContain('\nimport');
  await expect.poll(() => text(page)).not.toContain('// const');

  await page.keyboard.press('Tab');
  await expect.poll(() => text(page)).toMatch(/^const {2}a = 1;/);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Fold all', exact: true })).toBeFocused();
});

test('copies, cuts and pastes through the browser’s own clipboard', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Shift+End');
  await expect.poll(() => selected(page)).toMatch(/^import .*';$/);
  // The clipboard's shortcut is the browser's, so it goes by the machine.
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(() => text(page)).toMatch(/^\n\n\/\*\*/);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => text(page)).toMatch(/^\nimport .*';\n\/\*\*/);
});

test('takes a composition, and one the browser itself makes', async ({ page, browserName }) => {
  await open(page, 'shop.json');

  // What an input method sends, in the order each engine sends it.
  await page.evaluate(() => {
    const at = document.activeElement!;
    const say = (type: string, data: string): boolean =>
      at.dispatchEvent(new CompositionEvent(type, { data, bubbles: true }));
    say('compositionstart', '');
    say('compositionupdate', 'に');
    say('compositionupdate', 'にほん');
  });
  // Drawn while it is composed, and not yet the file's.
  await expect(page.getByText('Line 1, column 1')).toBeVisible();
  await page.evaluate(() =>
    document.activeElement!.dispatchEvent(new CompositionEvent('compositionend', { data: '日本', bubbles: true }))
  );
  await expect.poll(() => text(page)).toMatch(/^日本\{/);
  await expect(page.getByText('Line 1, column 3')).toBeVisible();

  if (browserName === 'chromium') {
    // Only Chromium lets a test drive its composition.
    const devtools = await page.context().newCDPSession(page);
    await devtools.send('Input.imeSetComposition', { text: 'ご', selectionStart: 1, selectionEnd: 1 });
    await devtools.send('Input.insertText', { text: '語' });
    await expect.poll(() => text(page)).toMatch(/^日本語\{/);
  }
  // An emoji panel's text comes with no key.
  await page.keyboard.insertText('🙂');
  await expect.poll(() => text(page)).toContain('🙂{');
});

test('loses nothing typed as fast as a machine can', async ({ page }) => {
  await open(page);
  const typed = '// 日本語 é 🙂 abc, 名前 x ';
  await page.keyboard.type(typed.repeat(4));
  await expect.poll(() => text(page)).toMatch(new RegExp(`^(${typed}){4}import`));
});

test('types at two carets put down with the pointer', async ({ page }) => {
  const box = await open(page);
  await page.keyboard.down('Alt');
  await page.mouse.click(box.x + 61, box.y + 38);
  await page.keyboard.up('Alt');
  await page.keyboard.type('> ');
  await expect.poll(() => text(page)).toMatch(/^> import .*\n> \n/);
});

// Without the helper, which hides the field being typed in from Playwright's roles.
plain('is an editor to a screen reader, with the lines about the caret in it', async ({ page }) => {
  await page.goto('/?example=codeeditor');
  const box = (await page.getByRole('textbox', { name: 'discount.ts' }).boundingBox())!;
  await page.mouse.click(box.x + 200, box.y + 18);
  const focused = page.locator('textarea:focus');
  await expect(focused).toBeAttached();
  await page.keyboard.press('Home');
  await expect(focused).toHaveRole('textbox');
  await expect(focused).toHaveAccessibleName('discount.ts');
  await expect(focused).toHaveAttribute('aria-description', 'Tab indents. Escape, then Tab, moves on.');
  await expect(focused).toHaveValue(/^import \{ formatMoney/);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByText('Line 2, column 1')).toBeVisible();
  expect(await focused.evaluate(at => (at as HTMLTextAreaElement).selectionStart)).toBe(
    (await text(page)).indexOf('\n') + 1
  );
});

test('types in the middle of 100,000 lines', async ({ page }) => {
  // That it costs no more than in a short one is held by `CodeEditor.budget.spec.ts`: this machine has no steady clock.
  const box = await open(page, 'stock.ts');
  const mod = await appKey(page);
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.wheel(0, 1_000_000);
  // The wheel glides, and a press lands on the line that is there.
  await expect
    .poll(async () => {
      await page.mouse.click(box.x + 200, box.y + 200);
      return page.getByText(/^Line 4\d{4}|^Line 5\d{4}/).count();
    })
    .toBe(1);
  await page.keyboard.press('Home');
  await page.keyboard.type('here ');
  await expect.poll(() => text(page)).toMatch(/^ {2}here \{ id: 'jn-[45]\d{4}'/m);
  await page.keyboard.press('Enter');
  await page.keyboard.press(`${mod}+z`);
  await expect.poll(() => text(page)).toMatch(/^ {2}here \{/m);
  await page.keyboard.press(`${mod}+Shift+z`);
  // The field holds ten lines about the caret, and the one above may be in the ten before.
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => text(page)).toMatch(/^ {2}here $/m);
});

test('folds with the pointer and the keyboard, and steps over what is folded', async ({ page }) => {
  const box = await open(page);
  // The arrow beside line 4, which starts the function.
  await page.mouse.click(box.x + 45, box.y + 8 + 3 * 20 + 10);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect(page.getByText('Line 4, column 1')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByText('Line 10, column 1')).toBeVisible();
  await page.keyboard.press('ArrowUp');
  const mac = (await appKey(page)) === 'Meta';
  await page.keyboard.press(mac ? 'Meta+Alt+BracketRight' : 'Control+Shift+BracketRight');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByText('Line 5, column 1')).toBeVisible();
});

test('completes as it is typed, by the keyboard and the pointer', async ({ page }) => {
  await open(page);
  await page.keyboard.type('order.c');
  await expect(page.getByRole('option')).toHaveCount(3);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { name: 'count' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect.poll(() => text(page)).toMatch(/^order\.countimport/);
  await page.keyboard.type(' ');
  await page.keyboard.press('Control+Space');
  await page.keyboard.type('form');
  await page.getByRole('option', { name: 'formatMoney' }).click();
  await expect.poll(() => text(page)).toMatch(/^order\.count formatMoneyimport/);
  // The keyboard is still the editor's.
  await page.keyboard.type('!');
  await expect.poll(() => text(page)).toMatch(/^order\.count formatMoney!import/);
});
