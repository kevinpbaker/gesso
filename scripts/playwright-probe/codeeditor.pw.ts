import type { Page } from '@playwright/test';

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

/** Opens the example, one of its files, and puts the caret at its start with a press. */
async function open(page: Page, file = 'discount.ts', name = file): Promise<{ x: number; y: number }> {
  await page.goto('/?example=codeeditor');
  await page.getByRole('radio', { name: file }).click();
  const editor = page.getByRole('textbox', { name });
  await expect(editor).toBeVisible();
  const box = (await editor.boundingBox())!;
  await page.mouse.click(box.x + 49, box.y + 18);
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
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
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

test('types at two carets put down with the pointer', async ({ page }) => {
  const box = await open(page);
  await page.keyboard.down('Alt');
  await page.mouse.click(box.x + 49, box.y + 38);
  await page.keyboard.up('Alt');
  await page.keyboard.type('> ');
  await expect.poll(() => text(page)).toMatch(/^> import .*\n> \n/);
});

test('is an editor to a screen reader, with the lines about the caret in it', async ({ page }) => {
  await page.goto('/?example=codeeditor');
  // Before it has focus, the text is the element's own.
  await expect(page.getByRole('textbox', { name: 'discount.ts' })).toContainText('import { formatMoney');
  await open(page);
  const focused = page.locator(':focus');
  await expect(focused).toHaveAccessibleName('discount.ts');
  await expect(focused).toHaveAttribute('aria-description', 'Tab indents. Escape, then Tab, moves on.');
  await expect(focused).toHaveValue(/^import \{ formatMoney/);
});

/** From each key's event on the page to the page hearing where the caret now is: there and back through the worker. */
async function answered(page: Page, keys: number): Promise<number> {
  await page.evaluate(() => {
    const place = (): string => document.body.innerText.match(/Line \d+, column \d+/)?.[0] ?? '';
    const times: number[] = [];
    let pressed = 0;
    let before = place();
    window.addEventListener('keydown', () => (pressed = performance.now()), { capture: true });
    new MutationObserver(() => {
      const now = place();
      if (now !== before && pressed > 0) {
        times.push(performance.now() - pressed);
        pressed = 0;
      }
      before = now;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
    Object.assign(window, { times });
  });
  for (let i = 0; i < keys; i++) {
    await page.keyboard.press('x');
    await page.waitForTimeout(40);
  }
  const times = await page.evaluate(() => (window as unknown as { times: number[] }).times);
  expect(times.length).toBeGreaterThan(keys / 2);
  return times.sort((a, b) => a - b)[times.length >> 1];
}

test('takes a key in 100,000 lines as it does in twelve', async ({ page, browserName }) => {
  await open(page);
  const short = await answered(page, 40);

  const box = await open(page, '100,000 lines', 'stock.ts');
  await page.mouse.move(box.x + 200, box.y + 200);
  // To the end, as a thumb dragged there would, and back to somewhere near the middle.
  const mod = await appKey(page);
  await page.keyboard.press(mod === 'Meta' ? 'Meta+ArrowDown' : 'Control+End');
  await expect(page.getByText('Line 100000, column 3')).toBeVisible();
  await page.mouse.wheel(0, -1_000_000);
  await page.waitForTimeout(300);
  await page.mouse.click(box.x + 200, box.y + 200);
  await expect(page.getByText(/^Line [45]\d{4}, /)).toBeVisible();
  const long = await answered(page, 40);

  console.log(
    `[code editor] ${browserName}: a key is answered in ${long.toFixed(1)} ms in 100,000 lines, ${short.toFixed(1)} in 12`
  );
  // Both wait for a refresh, so the length of the file would have to cost one more to show.
  expect(long).toBeLessThan(short + 34);
});
