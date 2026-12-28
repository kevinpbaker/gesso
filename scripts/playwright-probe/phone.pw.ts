import type { Page } from '@playwright/test';

import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';

/**
 * What a phone does that a desk does not, done to a real browser's own
 * field: a caret moved with no key, a delete under a key with no name,
 * and a hold on selected text. No phone and no phone's keyboard runs
 * here. The order of a delete is Chrome for Android's own, from
 * `ImeAdapterImpl.java` and `input_method_controller.cc`;
 * `EditingProxy.phone.spec.ts` says more of it.
 */

/** Has the page believe a finger is its main pointer, and keeps what it writes to the clipboard. */
async function asPhone(page: Page, finger = true): Promise<void> {
  await page.addInitScript(coarse => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = query => {
      const list = real(query);
      if (/pointer: (coarse|fine)/.test(query)) {
        Object.defineProperty(list, 'matches', { value: query.includes('coarse') === coarse });
      }
      return list;
    };
    const copied: string[] = [];
    Object.assign(window, { copied });
    const clipboard = { writeText: (text: string) => Promise.resolve(void copied.push(text)) };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
  }, finger);
}

const copied = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { copied: string[] }).copied);

const field = (page: Page): Promise<{ text: string; selected: string; left: number }> =>
  page.evaluate(() => {
    const at = document.activeElement as HTMLTextAreaElement;
    const selected = at.value?.slice(at.selectionStart, at.selectionEnd);
    return { text: at.value, selected, left: at.getBoundingClientRect().left };
  });
const text = async (page: Page): Promise<string> => (await field(page)).text;

/** Presses beside the order number, which reads #4987, and so puts the caret at its end. */
async function openOrder(page: Page): Promise<void> {
  const caret = () => page.evaluate(() => (document.activeElement as HTMLTextAreaElement).selectionStart);
  await page.goto('/?example=textinput');
  await page.getByRole('textbox', { name: 'Order number' }).click();
  await expect.poll(() => text(page)).toBe('#4987');
  await expect.poll(caret).toBe(5);
}

/** The keyboard moves the element's caret, and says nothing. */
const slide = (page: Page, to: number): Promise<void> =>
  page.evaluate(at => (document.activeElement as HTMLTextAreaElement).setSelectionRange(at, at), to);

test('types where the keyboard put the caret', async ({ page }) => {
  await asPhone(page);
  await openOrder(page);
  const { left } = await field(page);

  await slide(page, 1);
  // The field stands at the caret, so it has moved once the app has heard.
  await expect.poll(async () => (await field(page)).left).toBeLessThan(left - 10);
  await page.keyboard.insertText('1');
  await expect.poll(() => text(page)).toBe('#14987');

  // And straight away, before the browser has said that the caret moved.
  await page.evaluate(() => {
    const at = document.activeElement as HTMLTextAreaElement;
    at.setSelectionRange(4, 4);
    at.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: '0', bubbles: true }));
  });
  await expect.poll(() => text(page)).toBe('#149087');
  await page.keyboard.insertText('0');
  await expect.poll(() => text(page)).toBe('#1490087');
});

test('leaves the caret to the keys and the mouse at a desk', async ({ page }) => {
  await asPhone(page, false);
  await openOrder(page);
  await slide(page, 1);
  await page.keyboard.insertText('1');
  await expect.poll(() => text(page)).toBe('#49871');
});

/** What Chrome for Android does to the field for a Backspace that takes `count` characters. */
const deleteAsAndroid = (page: Page, count: number): Promise<void> =>
  page.evaluate(n => {
    const at = document.activeElement as HTMLTextAreaElement;
    const key = (type: string): void => {
      const event = new KeyboardEvent(type, { key: 'Unidentified', bubbles: true, cancelable: true });
      Object.defineProperty(event, 'keyCode', { value: 229 });
      at.dispatchEvent(event);
    };
    const inputType = 'deleteContentBackward';
    key('keydown');
    if (at.selectionStart === at.selectionEnd) {
      at.setSelectionRange(at.selectionStart - n, at.selectionStart);
    }
    // It deletes whatever the page answers.
    at.dispatchEvent(new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true }));
    at.setRangeText('', at.selectionStart, at.selectionEnd, 'end');
    at.dispatchEvent(new InputEvent('input', { inputType, bubbles: true }));
    key('keyup');
  }, count);

test('deletes under a key with no name, as Chrome for Android does', async ({ page, browserName }) => {
  await asPhone(page);
  await openOrder(page);

  await deleteAsAndroid(page, 1);
  await expect.poll(() => text(page)).toBe('#498');
  // Two faster than a frame, and what was typed next.
  await deleteAsAndroid(page, 1);
  await deleteAsAndroid(page, 1);
  await page.keyboard.insertText('56');
  await expect.poll(() => text(page)).toBe('#456');
  // A held key takes more than one at a time.
  await deleteAsAndroid(page, 3);
  await expect.poll(() => text(page)).toBe('#');
  await page.keyboard.insertText('7 8');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(async () => (await field(page)).selected).toBe(' 8');
  await deleteAsAndroid(page, 1);
  await expect.poll(() => text(page)).toBe('#7');

  if (browserName === 'chromium') {
    // And one that Chromium's own editor makes, with the events it fires.
    const devtools = await page.context().newCDPSession(page);
    const key = { key: 'Unidentified', windowsVirtualKeyCode: 229 };
    await devtools.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key, commands: ['deleteBackward'] });
    await devtools.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    await expect.poll(() => text(page)).toBe('#');
  }
});

test('still deletes one character for a Backspace that has its name', async ({ page }) => {
  await asPhone(page);
  await openOrder(page);
  await page.keyboard.press('Backspace');
  await expect.poll(() => text(page)).toBe('#498');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Backspace');
  await expect.poll(() => text(page)).toBe('#48');
});

test('copies from the menu of a right-click', async ({ page }) => {
  await asPhone(page, false);
  await page.goto('/?example=contextmenus');
  const box = (await page.getByRole('textbox', { name: 'Reply' }).boundingBox())!;
  const at = [box.x + 40, box.y + box.height / 2] as const;
  await page.mouse.dblclick(...at);
  await expect.poll(async () => (await field(page)).selected).toMatch(/^\w+$/);
  const { selected } = await field(page);

  await page.mouse.click(...at, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Copy' }).click();
  await expect.poll(() => copied(page)).toEqual([selected]);
  await expect.poll(async () => (await field(page)).selected).toBe(selected);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  test('copies a word that is held', async ({ page, browserName }) => {
    // Only Chromium lets a test put a finger down and leave it there.
    if (browserName !== 'chromium') {
      return;
    }
    await asPhone(page);
    await page.goto('/?example=contextmenus');
    const devtools = await page.context().newCDPSession(page);
    const finger = async (x: number, y: number, ms: number): Promise<void> => {
      await devtools.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
      await page.waitForTimeout(ms);
      await devtools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };

    const box = (await page.getByRole('textbox', { name: 'Reply' }).boundingBox())!;
    const at = [box.x + 40, box.y + box.height / 2] as const;
    await finger(...at, 30);
    await page.waitForTimeout(80);
    await finger(...at, 30);
    await expect.poll(async () => (await field(page)).selected).toMatch(/^\w+$/);
    const { selected } = await field(page);

    await page.waitForTimeout(600);
    await finger(...at, 900);
    await page.getByRole('menuitem', { name: 'Copy' }).tap();
    await expect.poll(() => copied(page)).toEqual([selected]);
  });
});
