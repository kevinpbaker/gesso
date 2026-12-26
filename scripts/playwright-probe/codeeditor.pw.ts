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
  await page.goto('/?example=codeeditor&frames');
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

test('loses nothing typed as fast as a machine can', async ({ page }) => {
  await open(page);
  const typed = '// 日本語 é 🙂 abc, 名前 x ';
  await page.keyboard.type(typed.repeat(4));
  await expect.poll(() => text(page)).toMatch(new RegExp(`^(${typed}){4}import`));
});

test('types at two carets put down with the pointer', async ({ page }) => {
  const box = await open(page);
  await page.keyboard.down('Alt');
  await page.mouse.click(box.x + 49, box.y + 38);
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

interface Took {
  /** From a key's event on the page to the page hearing that the frame it made is drawn. */
  readonly key: number;
  /** The worker's own time for that frame, and for one of a scroll. */
  readonly frame: number;
  readonly scroll: number;
}

const middle = (all: number[]): number => all.sort((a, b) => a - b)[all.length >> 1];

/** What typing and scrolling take where the caret is. */
async function measure(page: Page, box: { x: number; y: number }): Promise<Took> {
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
      return first === undefined ? [] : [{ key: first.at - key, frame: first.ms }];
    });
    frames.length = 0;
    return answers;
  });
  expect(typed.length).toBeGreaterThan(30);
  await page.mouse.move(box.x + 200, box.y + 200);
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, i % 20 < 10 ? 90 : -90);
    await page.waitForTimeout(16);
  }
  const scrolled = await page.evaluate(() => (window as unknown as Measured).frames.map(frame => frame.ms));
  return {
    key: middle(typed.map(one => one.key)),
    frame: middle(typed.map(one => one.frame)),
    scroll: middle(scrolled)
  };
}

test('types and scrolls in 100,000 lines within a frame, as it does in fourteen', async ({ page, browserName }) => {
  const short = await measure(page, await open(page));
  const box = await open(page, 'stock.ts');
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.wheel(0, 1_000_000);
  await page.waitForTimeout(400);
  await page.mouse.click(box.x + 200, box.y + 200);
  await expect(page.getByText(/^Line [45]\d{4}, /)).toBeVisible();
  const long = await measure(page, box);

  const say = ({ key, frame, scroll }: Took): string =>
    `a key ${key.toFixed(1)} ms to its frame, of which the frame ${frame.toFixed(1)}; a scroll's frame ${scroll.toFixed(1)}`;
  console.log(
    `PHASES ${browserName} ` +
      (await page.evaluate(() => JSON.stringify((window as unknown as { frames: object[] }).frames.slice(-6))))
  );
  console.log(`[code editor] ${browserName}, 100,000 lines: ${say(long)}`);
  console.log(`[code editor] ${browserName}, 14 lines: ${say(short)}`);
  expect(long.frame).toBeLessThan(16.7);
  expect(long.scroll).toBeLessThan(16.7);
  // What the length of the file adds, on a machine that may be busy.
  expect(long.key).toBeLessThan(short.key + 16.7);
});
