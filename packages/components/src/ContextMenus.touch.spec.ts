import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Column, editorFor, Text, type UiNode } from 'gesso-core';
import { createComponent, type ShellRequest } from 'gesso-framework';
import { renderTest } from 'gesso-testing';

import { ContextMenus } from './ContextMenus';
import { TextArea } from './TextInput';

/**
 * Copying with a finger: a double tap takes a word, a hold on it asks
 * for the menu, and Copy takes it. Every contact goes through the
 * pointer controller, down and up, since it was the press at the start of
 * the hold that lost the selection.
 */
describe('copying by finger', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const HOLD = 600;

  function mount() {
    let input!: UiNode;
    let words!: UiNode;
    const ui = renderTest(
      createComponent(ContextMenus, {
        children: Column(
          { gap: 40, padding: 20 },
          createComponent(TextArea, {
            label: 'Reply',
            defaultValue: 'two bowls arrived today',
            width: 300,
            ref: (n: UiNode | null) => void (n !== null && (input = n))
          }),
          Text({
            text: 'plain words here',
            selectable: true,
            ref: (n: UiNode | null) => void (n !== null && (words = n))
          })
        )
      }),
      { width: 400, height: 400 }
    );
    ui.frame();
    const requests: ShellRequest[] = [];
    ui.runtime.onShellRequest(request => requests.push(request));

    const touch = { buttons: 1, pointer: 'touch' } as const;
    const wait = (ms: number): void => {
      vi.advanceTimersByTime(ms);
      ui.frame();
    };
    const down = (x: number, y: number): void => {
      ui.fireEvent.pointerDown(x, y, touch);
      ui.frame();
    };
    const move = (x: number, y: number): void => {
      ui.fireEvent.pointerMove(x, y, touch);
      ui.frame();
    };
    const up = (x: number, y: number): void => {
      ui.fireEvent.pointerUp(x, y, { ...touch, buttons: 0 });
      ui.frame();
    };
    const tap = (x: number, y: number): void => {
      down(x, y);
      wait(40);
      up(x, y);
    };
    /** The middle of the nth character of a node's first line. */
    const at = (node: UiNode, n: number): [number, number] => {
      const box = ui.getLayout(node);
      const caret = ui.runtime.input.editing.caretRectOf(node, n);
      return caret === null
        ? [box.x + n * 7 + 3, box.y + box.height / 2]
        : [box.x + caret.x + 3, box.y + caret.y + caret.height / 2];
    };
    const selected = (): string => {
      const { text, start, end } = editorFor(input);
      return text.slice(start, end);
    };
    const copied = async (): Promise<unknown[]> => {
      // The command asks the shell in a task of its own.
      await vi.advanceTimersByTimeAsync(0);
      return requests.filter(request => request.type === 'clipboard').map(request => 'text' in request && request.text);
    };
    const choose = (name: string): void => {
      const box = ui.getLayout(ui.getByRole('menuitem', { name }));
      tap(box.x + box.width / 2, box.y + box.height / 2);
    };
    return { ui, input: () => input, words: () => words, down, move, up, tap, wait, at, selected, copied, choose };
  }

  function doubleTap(page: ReturnType<typeof mount>, [x, y]: [number, number]): void {
    page.tap(x, y);
    page.wait(100);
    page.tap(x, y);
    page.wait(100);
  }

  it('copies the word a double tap took, from a hold on it', async () => {
    const page = mount();
    const [x, y] = page.at(page.input(), 6);
    doubleTap(page, [x, y]);
    expect(page.selected()).toBe('bowls');
    page.wait(600);

    page.down(x, y);
    expect(page.selected()).toBe('bowls');
    page.wait(HOLD);
    expect(page.ui.getByRole('menu')).toBeTruthy();
    // The finger is never quite still, and it lifts off a menu that is open.
    page.move(x + 3, y + 2);
    page.up(x + 3, y + 2);
    expect(page.selected()).toBe('bowls');

    page.choose('Copy');
    expect(await page.copied()).toEqual(['bowls']);
  });

  it('copies when the hold comes straight after the double tap', async () => {
    const page = mount();
    const [x, y] = page.at(page.input(), 6);
    doubleTap(page, [x, y]);
    page.down(x, y);
    page.wait(HOLD);
    page.up(x, y);
    page.choose('Copy');
    expect(await page.copied()).toEqual(['bowls']);
  });

  it('copies selected text that nobody types into', async () => {
    const page = mount();
    const [x, y] = page.at(page.words(), 8);
    doubleTap(page, [x, y]);
    page.wait(600);
    page.down(x, y);
    page.wait(HOLD);
    page.up(x, y);
    page.choose('Copy');
    expect(await page.copied()).toEqual(['words']);
  });

  it('puts the caret where a tap on the selection was, once the finger lifts', () => {
    const page = mount();
    const [x, y] = page.at(page.input(), 6);
    doubleTap(page, [x, y]);
    page.wait(600);
    page.down(x, y);
    page.up(x, y);
    expect([editorFor(page.input()).start, editorFor(page.input()).end]).toEqual([6, 6]);
    // And a second tap still makes a pair with it.
    page.wait(100);
    page.tap(x, y);
    expect(page.selected()).toBe('bowls');
  });

  it('selects anew from where a finger set off across the selection', () => {
    const page = mount();
    const [x, y] = page.at(page.input(), 6);
    doubleTap(page, [x, y]);
    page.wait(600);
    page.down(x, y);
    page.move(x + 4, y);
    expect(page.selected()).toBe('bowls');
    const [far] = page.at(page.input(), 12);
    page.move(far, y);
    expect(page.selected()).toBe('wls ar');
    page.up(far, y);
    expect(page.selected()).toBe('wls ar');
  });

  it('moves the caret at once for a finger beside the selection, and for a mouse on it', () => {
    const page = mount();
    const [x, y] = page.at(page.input(), 6);
    doubleTap(page, [x, y]);
    page.wait(600);
    const [beside] = page.at(page.input(), 14);
    page.down(beside, y);
    expect(page.selected()).toBe('');
    page.up(beside, y);

    page.wait(600);
    doubleTap(page, [x, y]);
    page.wait(600);
    page.ui.fireEvent.pointerDown(x, y);
    expect(page.selected()).toBe('');
    page.ui.fireEvent.pointerUp(x, y);
  });

  it('keeps the selection when the browser takes the press away', () => {
    const page = mount();
    const [x, y] = page.at(page.input(), 6);
    doubleTap(page, [x, y]);
    page.wait(600);
    page.down(x, y);
    page.ui.runtime.input.pointer.pointerCancel({ id: 1, kind: 'touch' });
    expect(page.selected()).toBe('bowls');
    const [end] = page.at(page.input(), 20);
    page.tap(end, y);
    expect(page.selected()).toBe('');
  });
});
