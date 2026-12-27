import { BehaviorSubject } from 'rxjs';
import { map } from 'rxjs/operators';
import { describe, expect, it, vi } from 'vitest';
import { type PaintSurface, type UiNode, type UiPaint } from 'gesso-core';
import { createComponent, type ComponentProps } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';

import { CodeEditor, type CodeEditorHandle, type CodeSelectionChange } from './CodeEditor';
import { wordCompletions } from './completion';
import { typescriptLanguage, type CodeLanguage } from './language';

/** Where the text starts in the box, and how far on each character and row is: three digits of numbers and the arrows that fold, 13px, 0.6 wide. */
const LEFT = 60;
const TOP = 8;
const CHAR = 13 * 0.6;
const ROW = 20;

const at = (line: number, column: number): [number, number] => [LEFT + column * CHAR + 1, TOP + line * ROW + 10];

type EditorProps = ComponentProps<typeof CodeEditor>;

interface Mounted {
  readonly ui: Rendered;
  readonly editor: CodeEditorHandle;
  readonly node: UiNode;
}

/** The editor alone in an 800 by 600 window, and its handle. */
function mount(props: EditorProps = {}): Mounted {
  let editor: CodeEditorHandle | null = null;
  const ui = renderTest(
    createComponent(CodeEditor, { width: 800, height: 600, ...props, editorRef: now => (editor = now ?? editor) })
  );
  ui.frame();
  return { ui, editor: editor!, node: ui.getByRole('textbox') };
}

const lines = (count: number): string => Array.from({ length: count }, (_, i) => `const line${i} = ${i};`).join('\n');

/** What the editor scrolls: its text, its carets, then its numbers. */
const content = (node: UiNode): UiNode => node.firstChild!.firstChild!;

/** The painted nodes under one, from the top down: its strips of rows. */
function strips(node: UiNode): { node: UiNode; paint: UiPaint; top: number }[] {
  const found: { node: UiNode; paint: UiPaint; top: number }[] = [];
  const walk = (inside: UiNode): void => {
    const paint = inside.properties.get('paint') as UiPaint | undefined;
    if (paint !== undefined && (inside.properties.get('height') as number) > 0) {
      found.push({ node: inside, paint, top: inside.properties.get('top') as number });
    }
    for (let child = inside.firstChild; child !== null; child = child.nextSibling) {
      walk(child);
    }
  };
  walk(node);
  return found.sort((a, b) => a.top - b.top);
}

/** The words a painter draws, in the order it draws them. */
function words(paint: UiPaint): string[] {
  const made: string[] = [];
  const surface = new Proxy({} as PaintSurface, {
    get:
      (_, name: string) =>
      (...args: unknown[]) => {
        if (name === 'text') {
          made.push((args[0] as string).trim());
        }
        return name === 'measureText' ? (args[0] as string).length * CHAR : undefined;
      }
  });
  const none = { paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0 };
  paint.draw(surface, { width: 800, height: 600, ...none, scale: 1 });
  return made;
}

/** Each strip's box holds its text, then the numbers beside it. */
const boxesOf = (node: UiNode): UiNode[] => {
  const boxes: UiNode[] = [];
  const walk = (inside: UiNode): void => {
    if (inside.lastChild?.properties.get('position') === 'sticky') {
      boxes.push(inside);
      return;
    }
    for (let child = inside.firstChild; child !== null; child = child.nextSibling) {
      walk(child);
    }
  };
  walk(content(node));
  return boxes.sort((a, b) => (a.properties.get('top') as number) - (b.properties.get('top') as number));
};
const gutterOf = (node: UiNode): UiNode => boxesOf(node)[0].lastChild!;

/** What the text's strips draw, and what the numbers beside them say. */
const textStrips = (node: UiNode) => boxesOf(node).map(box => strips(box.firstChild!)[0]);
const drawn = (node: UiNode): string[] => textStrips(node).flatMap(strip => words(strip.paint));
const numbered = (node: UiNode): string[] =>
  boxesOf(node).flatMap(box => strips(box.lastChild!).flatMap(strip => words(strip.paint)));

/** Where the carets are, in the window. */
function carets(ui: Rendered, node: UiNode): { x: number; y: number }[] {
  const boxes: { x: number; y: number }[] = [];
  const walk = (inside: UiNode): void => {
    const box = ui.getVisibleBox(inside);
    if (box.width === 2) {
      boxes.push({ x: Math.round(box.x + 1), y: box.y });
    }
    for (let child = inside.firstChild; child !== null; child = child.nextSibling) {
      walk(child);
    }
  };
  walk(node);
  return boxes;
}

describe('CodeEditor', () => {
  describe('drawing', () => {
    it('shows its text with a number for each line', () => {
      const { node } = mount({ value: 'one\ntwo' });
      expect(drawn(node)).toEqual(['one', 'two']);
      expect(numbered(node)).toEqual(['1', '2']);
    });

    it('draws only the rows about the view, whatever the length of the file', () => {
      const { ui, node } = mount({ value: lines(100_000) });
      expect(drawn(node).length).toBeLessThan(60);
      const before = ui.getVisibleBox(content(node)).height;
      expect(before).toBe(100_000 * ROW + 2 * TOP);
      ui.fireEvent.wheel({ x: 400, y: 300, deltaY: 1_000_000 });
      ui.frame();
      expect(numbered(node)).toContain('50000');
      expect(drawn(node)).toContain('const line50000 = 50000;');
      expect(drawn(node).length).toBeLessThan(60);
    });

    it('draws nothing again for a scroll inside the rows it has drawn, and one strip for each it comes to', () => {
      const { ui, node } = mount({ value: lines(1000) });
      const paints = () => new Set(textStrips(node).map(strip => strip.paint));
      const before = paints();
      ui.fireEvent.wheel({ x: 400, y: 300, deltaY: 20 });
      ui.frame();
      expect(ui.getVisibleBox(content(node)).y).toBe(-20);
      expect(paints()).toEqual(before);
      ui.fireEvent.wheel({ x: 400, y: 300, deltaY: 160 });
      ui.frame();
      // 180 pixels are nine rows, and a strip is four.
      expect([...paints()].filter(paint => !before.has(paint))).toHaveLength(2);
    });

    it('draws again only the strip a key changed', () => {
      const { ui, node, editor } = mount({ value: lines(1000), language: typescriptLanguage });
      ui.fireEvent.focus(node);
      editor.select({
        anchor: editor.offsetOf({ line: 12, column: 3 }),
        head: editor.offsetOf({ line: 12, column: 3 })
      });
      ui.frame();
      const before = textStrips(node).map(strip => strip.paint);
      ui.fireEvent.type('a');
      ui.frame();
      const changed = textStrips(node).flatMap((strip, i) => (strip.paint === before[i] ? [] : [i]));
      expect(changed).toEqual([2]);
    });

    it('draws only that strip as a line goes on past the edge, but for a step across now and then', () => {
      const { ui, node } = mount({ value: lines(40) });
      ui.fireEvent.focus(node);
      ui.fireEvent.type('x'.repeat(100));
      ui.frame();
      let whole = 0;
      let across = 0;
      for (let key = 0; key < 64; key++) {
        const before = textStrips(node).map(strip => strip.paint);
        const { x } = ui.getVisibleBox(content(node));
        ui.fireEvent.type('x');
        ui.frame();
        const after = textStrips(node).map(strip => strip.paint);
        expect(after[0]).not.toBe(before[0]);
        whole += after[1] === before[1] ? 0 : 1;
        across += ui.getVisibleBox(content(node)).x === x ? 0 : 1;
        expect(carets(ui, node)[0].x).toBeLessThan(800);
      }
      // 64 characters are 500 pixels: a step is 128, and the part drawn moves by 256.
      expect(whole).toBeLessThanOrEqual(6);
      expect(across).toBeGreaterThan(2);
      expect(across).toBeLessThanOrEqual(5);
    });

    it('keeps what is selected in its place when text goes in above it', () => {
      const { ui, node, editor } = mount({ value: lines(100) });
      ui.fireEvent.focus(node);
      editor.select({
        anchor: editor.offsetOf({ line: 9, column: 1 }),
        head: editor.offsetOf({ line: 20, column: 1 })
      });
      ui.frame();
      const before = textStrips(node).map(strip => strip.paint);
      editor.edit([{ from: 0, to: 0, insert: 'abc ' }]);
      ui.frame();
      const changed = textStrips(node).flatMap((strip, i) => (strip.paint === before[i] ? [] : [i]));
      expect(changed).toEqual([0]);
    });

    it('colours the text with its language', () => {
      const { node } = mount({ value: "const a = 'b';", language: typescriptLanguage });
      expect(drawn(node)).toEqual(['const', 'a', '=', "'b'", ';']);
    });

    it('keeps drawing, and says so, when a language throws', () => {
      const said = vi.spyOn(console, 'error').mockImplementation(() => {});
      const broken: CodeLanguage<null> = {
        name: 'broken',
        start: null,
        tokenize: () => {
          throw new Error('no');
        }
      };
      const { node } = mount({ value: 'one\ntwo', language: broken });
      expect(drawn(node)).toEqual(['one', 'two']);
      expect(said).toHaveBeenCalledTimes(1);
      said.mockRestore();
    });

    it('has the strips about the view ready before they are seen, each with nodes of its own', () => {
      const { ui, node } = mount({ value: lines(1000) });
      const tops = () => new Map(boxesOf(node).map(box => [box.properties.get('top') as number, box]));
      ui.fireEvent.wheel({ x: 400, y: 300, deltaY: 4000 });
      ui.frame();
      const before = tops();
      // From row 199.6 to 229.6: strips 49 to 57, and two more on each side.
      expect([...before.keys()].map(top => (top - TOP) / (4 * ROW))).toEqual([
        47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59
      ]);
      ui.fireEvent.wheel({ x: 400, y: 300, deltaY: 160 });
      ui.frame();
      // A node given another strip's text would be drawn out in full for a few frames before it was kept.
      const after = tops();
      expect([...after].filter(([top]) => before.has(top)).every(([top, box]) => before.get(top) === box)).toBe(true);
      expect([...after.values()].filter(box => ![...before.values()].includes(box))).toHaveLength(2);
      // To another part of the file, the nodes there are will do: building a screen of them is most of a frame.
      ui.fireEvent.wheel({ x: 400, y: 300, deltaY: 9000 });
      ui.frame();
      expect([...tops().values()].every(box => [...after.values()].includes(box))).toBe(true);
      expect(drawn(node)[0]).toBe('const line648 = 648;');
    });

    it('hides a caret the text has taken under the numbers', () => {
      const { ui, node } = mount({ value: 'x'.repeat(500) });
      ui.fireEvent.focus(node);
      ui.frame();
      expect(carets(ui, node)).toHaveLength(1);
      ui.fireEvent.wheel({ x: 400, y: 300, deltaX: 30 });
      ui.frame();
      expect(carets(ui, node)).toHaveLength(0);
      ui.fireEvent.wheel({ x: 400, y: 300, deltaX: -30 });
      ui.frame();
      expect(carets(ui, node)).toHaveLength(1);
    });

    it('leaves out the numbers when asked', () => {
      const { node } = mount({ value: 'one', lineNumbers: false });
      expect(numbered(node)).toEqual([]);
    });

    it('wraps a line that does not fit, and numbers it once', () => {
      const { node } = mount({ value: `${'word '.repeat(40)}\nlast`, wrap: true });
      expect(drawn(node).length).toBe(4);
      expect(numbered(node)).toEqual(['1', '2']);
    });

    it('keeps the numbers in place when it scrolls across', () => {
      const { ui, node } = mount({ value: 'x'.repeat(500) });
      const gutter = gutterOf(node);
      expect(ui.getVisibleBox(gutter)).toMatchObject({ x: 0, width: 52 });
      ui.fireEvent.wheel({ x: 400, y: 300, deltaX: 900 });
      ui.frame();
      expect(ui.getVisibleBox(content(node)).x).toBe(-900);
      expect(ui.getVisibleBox(gutter)).toMatchObject({ x: 0, width: 52 });
    });

    it('draws the part of a very long line that is in view', () => {
      const { ui, node } = mount({ value: 'x'.repeat(1_000_000) });
      expect(drawn(node)[0].length).toBeLessThan(400);
      ui.fireEvent.focus(node);
      ui.fireEvent.press('End');
      ui.frame();
      expect(drawn(node)[0].length).toBeLessThan(400);
      expect(carets(ui, node)[0].x).toBeGreaterThan(700);
      expect(carets(ui, node)[0].x).toBeLessThan(800);
    });
  });

  describe('typing', () => {
    it('puts typed text at the caret and tells the application', () => {
      const onChange = vi.fn();
      const { ui, node, editor } = mount({ value: 'one', onChange });
      ui.fireEvent.focus(node);
      ui.fireEvent.press('End');
      ui.fireEvent.type('!');
      ui.fireEvent.type(' ');
      ui.fireEvent.type('b');
      ui.frame();
      expect(editor.text).toBe('one! b');
      expect(onChange.mock.calls.map(call => call[0])).toEqual(['one!', 'one! ', 'one! b']);
      expect(drawn(node)).toEqual(['one! b']);
      expect(carets(ui, node)).toEqual([{ x: Math.round(LEFT + 6 * CHAR), y: TOP }]);
    });

    it('types a space rather than scrolling by one', () => {
      const { ui, node, editor } = mount({ value: lines(200) });
      ui.fireEvent.focus(node);
      ui.fireEvent.press(' ', {}, { textFollows: true });
      ui.fireEvent.type(' ');
      ui.frame();
      expect(editor.text.startsWith(' const')).toBe(true);
      expect(ui.getVisibleBox(content(node)).y).toBe(0);
    });

    it('types a key whose text will not follow', () => {
      const { ui, node, editor } = mount();
      ui.fireEvent.focus(node);
      ui.fireEvent.press('a', {}, { textFollows: false });
      expect(editor.text).toBe('a');
    });

    it('goes in a step after an opening bracket, and gives the closing one its line', () => {
      const { ui, node, editor } = mount({ value: 'if (a) {}', language: typescriptLanguage });
      ui.fireEvent.focus(node);
      ui.fireEvent.press('End');
      ui.fireEvent.press('ArrowLeft');
      ui.fireEvent.press('Enter');
      ui.fireEvent.type('b');
      expect(editor.text).toBe('if (a) {\n  b\n}');
    });

    it('indents with Tab and out with Shift+Tab, and leaves with Tab after Escape', () => {
      const { ui, node, editor } = mount({ value: 'a\nb' });
      ui.fireEvent.focus(node);
      ui.fireEvent.press('a', { ctrl: true });
      ui.fireEvent.press('Tab');
      expect(editor.text).toBe('  a\n  b');
      ui.fireEvent.press('Tab', { shift: true });
      expect(editor.text).toBe('a\nb');
      // The first gives up the selection; the second frees the key.
      ui.fireEvent.press('Escape');
      ui.fireEvent.press('Escape');
      ui.fireEvent.press('Tab');
      expect(editor.text).toBe('a\nb');
      // Freed for one press only.
      ui.fireEvent.focus(node);
      ui.fireEvent.press('Tab');
      expect(editor.text).toBe('a\nb ');
    });

    it('undoes a run of typing at once, and does it again', () => {
      const { ui, node, editor } = mount({ value: 'x' });
      ui.fireEvent.focus(node);
      ui.fireEvent.type('a');
      ui.fireEvent.type('b');
      expect(editor.canUndo).toBe(true);
      ui.fireEvent.press('z', { ctrl: true });
      expect(editor.text).toBe('x');
      expect(editor.canUndo).toBe(false);
      ui.fireEvent.press('z', { ctrl: true, shift: true });
      expect(editor.text).toBe('abx');
      ui.fireEvent.beforeInput('historyUndo');
      expect(editor.text).toBe('x');
    });

    it('brings the caret into view, up, down and across', () => {
      const { ui, node } = mount({ value: `${lines(500)}\n${'x'.repeat(400)}` });
      ui.fireEvent.focus(node);
      ui.fireEvent.press('End', { ctrl: true });
      ui.frame();
      const [end] = carets(ui, node);
      expect(end.x).toBeLessThan(800);
      expect(end.x).toBeGreaterThan(600);
      expect(end.y + ROW).toBeLessThanOrEqual(600);
      ui.fireEvent.press('Home', { ctrl: true });
      ui.frame();
      expect(carets(ui, node)).toEqual([{ x: LEFT, y: TOP }]);
    });

    it('changes nothing when it is read only, and still copies', () => {
      const { ui, node, editor } = mount({ value: 'one', readOnly: true });
      ui.fireEvent.focus(node);
      ui.fireEvent.type('a');
      ui.fireEvent.paste('b');
      ui.fireEvent.press('Enter');
      ui.fireEvent.press('Backspace');
      expect(ui.fireEvent.cut()).toBe('one\n');
      expect(editor.text).toBe('one');
      ui.fireEvent.press('a', { ctrl: true });
      expect(ui.fireEvent.copy()).toBe('one');
      expect(ui.getSemantics(node).states).toContain('readonly');
    });
  });

  describe('the clipboard', () => {
    it('copies, cuts and pastes what is selected', () => {
      const { ui, node, editor } = mount({ value: 'one two' });
      ui.fireEvent.focus(node);
      editor.select({ anchor: 0, head: 4 });
      expect(ui.fireEvent.copy()).toBe('one ');
      expect(ui.fireEvent.cut()).toBe('one ');
      expect(editor.text).toBe('two');
      ui.fireEvent.press('End');
      ui.fireEvent.paste('\r\nthree');
      expect(editor.text).toBe('two\nthree');
    });

    it('copies a whole line with nothing selected, and puts it back as one', () => {
      const { ui, node, editor } = mount({ value: 'one\ntwo' });
      ui.fireEvent.focus(node);
      ui.fireEvent.press('ArrowRight');
      ui.fireEvent.press('c', { ctrl: true });
      const copied = ui.fireEvent.copy()!;
      expect(copied).toBe('one\n');
      ui.fireEvent.press('ArrowDown');
      ui.fireEvent.paste(copied);
      expect(editor.text).toBe('one\none\ntwo');
    });
  });

  describe('an input method', () => {
    it('shows what it has so far, and tells the application only what it commits', () => {
      const onChange = vi.fn();
      const { ui, node, editor } = mount({ value: 'ab', onChange });
      ui.fireEvent.focus(node);
      ui.fireEvent.press('ArrowRight');
      ui.fireEvent.compositionStart();
      ui.fireEvent.compositionUpdate('に');
      ui.fireEvent.compositionUpdate('にほ');
      ui.frame();
      expect(drawn(node).join('')).toBe('aにほb');
      expect(onChange).not.toHaveBeenCalled();
      ui.fireEvent.compositionEnd('日本');
      ui.frame();
      expect(editor.text).toBe('a日本b');
      expect(onChange.mock.calls).toEqual([['a日本b']]);
      ui.fireEvent.press('z', { ctrl: true });
      expect(editor.text).toBe('ab');
    });

    it('puts the text back when it is given up', () => {
      const { ui, node, editor } = mount({ value: 'ab' });
      ui.fireEvent.focus(node);
      editor.select({ anchor: 0, head: 2 });
      ui.fireEvent.compositionStart();
      ui.fireEvent.compositionUpdate('に');
      ui.fireEvent.compositionEnd('');
      expect(editor.text).toBe('ab');
      expect(editor.canUndo).toBe(false);
    });

    it('says where the caret is, so its window can stand there', () => {
      const { ui, node } = mount({ value: lines(500) });
      ui.fireEvent.focus(node);
      ui.fireEvent.press('End', { ctrl: true });
      ui.frame();
      const state = ui.runtime.input.editing.state()!;
      const [caret] = carets(ui, node);
      expect(state.caret!.x).toBeCloseTo(caret.x, 0);
      expect(state.caret!.y).toBeCloseTo(caret.y, 0);
    });

    it('replaces the word a correction names', () => {
      const { ui, node, editor } = mount({ value: `${lines(30)}\nteh end` });
      ui.fireEvent.focus(node);
      ui.fireEvent.press('End', { ctrl: true });
      const { text } = ui.runtime.input.editing.state()!;
      const start = text.indexOf('teh');
      ui.fireEvent.beforeInput('insertReplacementText', 'the', { start, end: start + 3, text: 'teh' });
      expect(editor.text.endsWith('\nthe end')).toBe(true);
    });

    it('goes where a phone’s keyboard put the caret, and deletes what it took', () => {
      const { ui, node, editor } = mount({ value: `${lines(30)}\none two three` });
      ui.fireEvent.focus(node);
      ui.fireEvent.press('End', { ctrl: true });
      const { editing } = ui.runtime.input;
      const start = editing.state()!.text.indexOf('two');
      editing.moveSelection(start, start);
      ui.fireEvent.beforeInput('insertText', '2 ');
      expect(editor.text.endsWith('\none 2 two three')).toBe(true);
      expect(editing.state()).toMatchObject({ selectionStart: start + 2, selectionEnd: start + 2 });
      ui.fireEvent.beforeInput('deleteContentBackward', null, { start: start - 4, end: start + 2, text: 'one 2 ' });
      expect(editor.text.endsWith('\ntwo three')).toBe(true);
    });
  });

  describe('the pointer', () => {
    const press = (ui: Rendered, x: number, y: number, modifiers = {}): void => {
      ui.fireEvent.pointerDown(x, y, { modifiers });
      ui.fireEvent.pointerUp(x, y, { modifiers });
    };

    it('puts the caret where it is pressed, and focuses', () => {
      const { ui, node, editor } = mount({ value: 'one two\nthree' });
      press(ui, ...at(1, 3));
      ui.frame();
      expect(editor.main).toMatchObject({ anchor: 11, head: 11 });
      expect(ui.runtime.input.focus.focusedNode).toBe(node);
    });

    it('selects a word at a second press, a line at a third', () => {
      const { ui, editor } = mount({ value: 'one two\nthree' });
      press(ui, ...at(0, 5));
      press(ui, ...at(0, 5));
      expect(editor.main).toMatchObject({ anchor: 4, head: 7 });
      press(ui, ...at(0, 5));
      expect(editor.main).toMatchObject({ anchor: 0, head: 8 });
    });

    it('selects by dragging, and by Shift', () => {
      const { ui, editor } = mount({ value: 'one two\nthree' });
      ui.fireEvent.pointerDown(...at(0, 4));
      ui.fireEvent.pointerMove(...at(1, 2), { buttons: 1 });
      ui.fireEvent.pointerUp(...at(1, 2));
      expect(editor.main).toMatchObject({ anchor: 4, head: 10 });
      press(ui, ...at(0, 1), { shift: true });
      expect(editor.main).toMatchObject({ anchor: 4, head: 1 });
    });

    it('selects a line from its number', () => {
      const { ui, editor } = mount({ value: 'one\ntwo\nthree' });
      press(ui, 10, TOP + ROW + 5);
      expect(editor.main).toMatchObject({ anchor: 4, head: 8 });
    });

    it('adds a caret with Alt, and types at both', () => {
      const { ui, node, editor } = mount({ value: 'one\ntwo' });
      press(ui, ...at(0, 0));
      press(ui, ...at(1, 0), { alt: true });
      ui.frame();
      expect(carets(ui, node)).toHaveLength(2);
      ui.fireEvent.type('> ');
      expect(editor.text).toBe('> one\n> two');
      ui.fireEvent.press('z', { ctrl: true });
      expect(editor.text).toBe('one\ntwo');
    });

    it('scrolls with a finger, and takes a tap for the caret', () => {
      const { ui, editor } = mount({ value: lines(500) });
      ui.fireEvent.pointerDown(...at(3, 6), { pointer: 'touch' });
      ui.fireEvent.pointerUp(...at(3, 6), { pointer: 'touch' });
      expect(editor.positionOf(editor.main.head)).toEqual({ line: 4, column: 7 });
      ui.fireEvent.pointerDown(300, 400, { pointer: 'touch' });
      ui.fireEvent.pointerMove(300, 350, { buttons: 1, pointer: 'touch' });
      ui.fireEvent.pointerMove(300, 250, { buttons: 1, pointer: 'touch' });
      ui.frame();
      ui.fireEvent.pointerUp(300, 250, { pointer: 'touch' });
      expect(editor.positionOf(editor.main.head)).toEqual({ line: 4, column: 7 });
    });
  });

  describe('the keys of an editor', () => {
    const run = (value: string, keys: [string, object?][], props: EditorProps = {}): CodeEditorHandle => {
      const { ui, node, editor } = mount({ value, language: typescriptLanguage, ...props });
      ui.fireEvent.focus(node);
      for (const [key, modifiers] of keys) {
        ui.fireEvent.press(key, modifiers);
      }
      return editor;
    };

    it('comments a line out and back in', () => {
      expect(run('  a', [['/', { ctrl: true }]]).text).toBe('  // a');
      expect(run('  // a', [['/', { ctrl: true }]]).text).toBe('  a');
      // With no language there is nothing to comment with.
      expect(run('{}', [['/', { ctrl: true }]], { language: undefined }).text).toBe('{}');
    });

    it('moves and copies lines', () => {
      expect(run('a\nb', [['ArrowDown', { alt: true }]]).text).toBe('b\na');
      expect(run('a\nb', [['ArrowDown', { alt: true, shift: true }]]).text).toBe('a\na\nb');
      expect(run('a\nb', [['k', { ctrl: true, shift: true }]]).text).toBe('b');
    });

    it('adds a caret below, and the next place a word stands', () => {
      expect(run('ab\ncd', [['ArrowDown', { ctrl: true, alt: true }]]).selections).toHaveLength(2);
      const twice: [string, object][] = [
        ['d', { ctrl: true }],
        ['d', { ctrl: true }]
      ];
      expect(run('ab x ab', twice).selections.map(({ anchor, head }) => [anchor, head])).toEqual([
        [0, 2],
        [5, 7]
      ]);
    });

    it('gives up its carets, then its selection, at Escape', () => {
      const editor = run('ab x ab', [['d', { ctrl: true }], ['d', { ctrl: true }], ['Escape']]);
      expect(editor.selections).toHaveLength(1);
      expect(editor.main).toMatchObject({ anchor: 5, head: 7 });
    });

    it('does the same from a menu, through the handle', () => {
      const { editor } = mount({ value: 'a\nb', language: typescriptLanguage });
      expect(editor.run('toggleComment')).toBe(true);
      expect(editor.text).toBe('// a\nb');
      expect(editor.run('undo')).toBe(true);
      expect(editor.run('undo')).toBe(false);
      expect(editor.run('moveLinesUp')).toBe(false);
    });

    it('leaves the keys it has no use for to the application', () => {
      const { ui, node } = mount({ value: 'a' });
      ui.fireEvent.focus(node);
      const taken = (key: string, modifiers = {}): boolean =>
        ui.runtime.input.keyboard.keyDown(
          key,
          { ctrl: false, shift: false, alt: false, meta: false, ...modifiers },
          false,
          ''
        ).defaultPrevented;
      expect(taken('s', { ctrl: true })).toBe(false);
      expect(taken('F5')).toBe(false);
      expect(taken('ArrowRight')).toBe(true);
    });
  });

  describe('the value', () => {
    it('is left alone when what it reported comes back, however late', () => {
      const value = new BehaviorSubject('a');
      const reported: string[] = [];
      const { editor } = mount({ value, onChange: next => void reported.push(next) });
      editor.insert('1');
      editor.insert('2');
      editor.insert('3');
      expect(reported).toEqual(['1a', '12a', '123a']);
      // An application that saves over a network answers in its own time.
      value.next(reported[0]);
      value.next(reported[1]);
      expect(editor.text).toBe('123a');
      expect(editor.canUndo).toBe(true);
      expect(editor.main.head).toBe(3);
    });

    it('is another file when it is anything else, and what was undone in the last one is not in it', () => {
      const value = new BehaviorSubject('a');
      const onChange = vi.fn();
      const { ui, node, editor } = mount({ value, onChange });
      editor.insert('1');
      onChange.mockClear();
      value.next('other');
      ui.frame();
      expect(editor.text).toBe('other');
      expect(drawn(node)).toEqual(['other']);
      expect(editor.canUndo).toBe(false);
      // It came from the application, which does not need telling.
      expect(onChange).not.toHaveBeenCalled();
    });

    it('goes back to a value it reported before, once later ones have come back', () => {
      const value = new BehaviorSubject('a');
      const { editor } = mount({ value, onChange: next => value.next(next) });
      editor.insert('1');
      editor.insert('2');
      value.next('a');
      expect(editor.text).toBe('a');
    });

    it('does not open the same file twice, one of mixed line breaks either', () => {
      const flag = new BehaviorSubject(0);
      const value = 'a\r\nb\nc';
      const { editor } = mount({ value: flag.pipe(map(() => value)) });
      editor.insert('1');
      flag.next(1);
      expect(editor.lineCount).toBe(3);
      expect(editor.canUndo).toBe(true);
    });

    it('keeps the line breaks the file came with', () => {
      const { editor } = mount({ value: 'a\r\nb' });
      editor.insert('x\n');
      expect(editor.text).toBe('x\r\na\r\nb');
      expect(editor.lineCount).toBe(3);
    });

    it('says where the caret is as people do', () => {
      const seen: CodeSelectionChange[] = [];
      const { editor } = mount({ value: 'one\ntwo', onSelectionChange: change => void seen.push(change) });
      editor.select({ anchor: 0, head: 5 });
      expect(seen.at(-1)?.position).toEqual({ line: 2, column: 2 });
      expect(editor.offsetOf({ line: 2, column: 2 })).toBe(5);
    });
  });

  describe('the handle', () => {
    it('edits as one step of undo, and carries the caret', () => {
      const { editor } = mount({ value: 'a=1\nb=2' });
      editor.select({ anchor: 7, head: 7 });
      editor.edit([
        { from: 1, to: 2, insert: ' = ' },
        { from: 5, to: 6, insert: ' = ' }
      ]);
      expect(editor.text).toBe('a = 1\nb = 2');
      expect(editor.main.head).toBe(11);
      editor.run('undo');
      expect(editor.text).toBe('a=1\nb=2');
    });

    it('refuses edits that overlap, and says which', () => {
      const { editor } = mount({ value: 'abc' });
      expect(() =>
        editor.edit([
          { from: 0, to: 2, insert: '' },
          { from: 1, to: 3, insert: '' }
        ])
      ).toThrow(/from 1 to 3 overlaps/);
      expect(() => editor.edit([{ from: 0, to: 9, insert: '' }])).toThrow(/3 characters/);
      expect(editor.text).toBe('abc');
    });

    it('scrolls to a line and leaves the caret', () => {
      const { ui, node, editor } = mount({ value: lines(1000) });
      editor.revealLine(500);
      ui.frame();
      expect(numbered(node)).toContain('500');
      expect(editor.main.head).toBe(0);
    });

    it('finds and replaces for the find bar', () => {
      const { ui, node, editor } = mount({ value: `${lines(300)}\nneedle Needle` });
      const { find } = editor;
      expect(find.search('needle', { matchCase: true })).toBe(1);
      expect(find.search('needle', { matchCase: false })).toBe(2);
      find.activate(1);
      ui.frame();
      expect(editor.main).toMatchObject({ anchor: editor.text.length - 6 });
      expect(numbered(node)).toContain('301');
      expect(find.replace!(1, 'pin')).toBe(1);
      expect(editor.text.endsWith('needle pin')).toBe(true);
      expect(find.replaceAll!('x')).toBe(1);
      expect(editor.text.endsWith('\nx pin')).toBe(true);
      find.clear();
    });
  });

  describe('undo', () => {
    const WINDOWS = 'a\r\nb\r\nc\r\n';

    it('takes back Windows text however it is put in: by a caller, a find bar, a completion, a correction', () => {
      const ways: [string, (made: Mounted) => void][] = [
        ['edit', ({ editor }) => editor.edit([{ from: 0, to: 0, insert: WINDOWS }])],
        ['insert', ({ editor }) => editor.insert(WINDOWS)],
        ['paste', ({ ui }) => ui.fireEvent.paste(WINDOWS)],
        [
          'replace',
          ({ editor }) => {
            editor.find.search('keep', { matchCase: true });
            editor.find.replace!(0, WINDOWS);
          }
        ],
        [
          'replaceAll',
          ({ editor }) => {
            editor.find.search('keep', { matchCase: true });
            editor.find.replaceAll!(WINDOWS);
          }
        ],
        [
          'a correction',
          ({ ui }) => ui.fireEvent.beforeInput('insertReplacementText', WINDOWS, { start: 0, end: 4, text: 'keep' })
        ]
      ];
      for (const [name, put] of ways) {
        const made = mount({ value: 'keep1\nkeep2' });
        made.ui.fireEvent.focus(made.node);
        made.editor.select({ anchor: 0, head: 0 });
        put(made);
        const { text } = made.editor;
        expect(text, name).toContain('a\nb\nc\n');
        made.editor.run('undo');
        expect(made.editor.text, name).toBe('keep1\nkeep2');
        made.editor.run('redo');
        expect(made.editor.text, name).toBe(text);
      }
      const { ui, editor, node } = mount({
        value: '\nkeep',
        completions: () => [{ label: 'loop', insert: 'for {\r\n}' }]
      });
      ui.fireEvent.focus(node);
      ui.fireEvent.type('l');
      ui.frame();
      ui.fireEvent.press('Enter');
      expect(editor.text).toBe('for {\n}\nkeep');
      expect(editor.main).toEqual({ anchor: 7, head: 7 });
      editor.run('undo');
      expect(editor.text).toBe('l\nkeep');
    });

    it('takes back Tab at several carets, and leaves each after its own spaces', () => {
      const { ui, editor, node } = mount({ value: 'a = 1\nbb = 2\nccc = 3' });
      ui.fireEvent.focus(node);
      editor.select([1, 8, 16].map(offset => ({ anchor: offset, head: offset })));
      ui.fireEvent.press('Tab');
      ui.fireEvent.type('=');
      expect(editor.text).toBe('a = = 1\nbb  = = 2\nccc = = 3');
      editor.run('undo');
      editor.run('undo');
      expect(editor.text).toBe('a = 1\nbb = 2\nccc = 3');
      expect(editor.canUndo).toBe(false);
    });
  });

  describe('a screen reader', () => {
    it('hears an editor with a name and how to leave it', () => {
      const { ui, node } = mount({ label: 'server.ts', value: 'one' });
      expect(ui.getSemantics(node)).toMatchObject({
        role: 'textbox',
        label: 'server.ts',
        description: 'Tab indents. Escape, then Tab, moves on.'
      });
      expect(ui.getSemantics(node).states ?? []).not.toContain('readonly');
    });

    it('reads the lines about the caret, which stay put as it moves among them', () => {
      const { ui, node } = mount({ value: lines(100) });
      ui.fireEvent.focus(node);
      const state = () => ui.runtime.input.editing.state()!;
      const { text } = state();
      expect(text.split('\n')).toHaveLength(10);
      ui.fireEvent.press('ArrowDown');
      expect(state().text).toBe(text);
      expect(state().selectionStart).toBe(text.indexOf('\n') + 1);
      for (let i = 0; i < 9; i++) {
        ui.fireEvent.press('ArrowDown');
      }
      expect(state().text.startsWith('const line10 ')).toBe(true);
      expect(state().selectionStart).toBe(0);
    });
  });

  describe('the caret', () => {
    it('blinks only while the editor and its window have the keyboard', async () => {
      vi.useFakeTimers();
      try {
        const { ui, node } = mount({ value: 'one' });
        const opacity = (): unknown => {
          let found: unknown;
          const walk = (inside: UiNode): void => {
            if (ui.getVisibleBox(inside).width === 2) found = inside.properties.get('opacity');
            for (let child = inside.firstChild; child !== null; child = child.nextSibling) walk(child);
          };
          walk(node);
          return found;
        };
        expect(carets(ui, node)).toHaveLength(0);
        ui.fireEvent.focus(node);
        ui.frame();
        expect(opacity()).toBe(1);
        vi.advanceTimersByTime(530);
        ui.frame();
        expect(opacity()).toBe(0);
        ui.fireEvent.type('a');
        ui.frame();
        expect(opacity()).toBe(1);
        ui.fireEvent.blur();
        ui.frame();
        expect(carets(ui, node)).toHaveLength(0);
        expect(vi.getTimerCount()).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('folding', () => {
    const CODE = 'function a() {\n  b();\n  c();\n}\nlast';
    const press = (ui: Rendered, x: number, y: number): void => {
      ui.fireEvent.pointerDown(x, y);
      ui.fireEvent.pointerUp(x, y);
    };
    /** The arrow beside a line. */
    const arrow = (line: number): [number, number] => [44, TOP + line * ROW + 10];

    it('folds from the arrow beside a line and opens from the mark at its end', () => {
      const { ui, node, editor } = mount({ value: CODE });
      press(ui, ...arrow(0));
      ui.frame();
      expect(drawn(node)).toEqual(['function a() {', '}', 'last']);
      expect(numbered(node)).toEqual(['1', '4', '5']);
      expect(editor.foldedLines).toEqual([1]);
      // The press was the arrow's: it did not select the line.
      expect(editor.main).toMatchObject({ anchor: 0, head: 0 });
      press(ui, ...at(0, 16));
      ui.frame();
      expect(numbered(node)).toEqual(['1', '2', '3', '4', '5']);
    });

    it('leaves a press where there is no arrow to select the line', () => {
      const { ui, editor } = mount({ value: CODE });
      press(ui, ...arrow(1));
      expect(editor.main).toMatchObject({ anchor: 15, head: 22 });
    });

    it('folds with a finger', () => {
      const { ui, editor } = mount({ value: CODE });
      ui.fireEvent.pointerDown(...arrow(0), { pointer: 'touch' });
      ui.fireEvent.pointerUp(...arrow(0), { pointer: 'touch' });
      expect(editor.foldedLines).toEqual([1]);
    });

    it('folds and opens from the keyboard, and says what it did', () => {
      const { ui, node, editor } = mount({ value: CODE });
      ui.fireEvent.focus(node);
      editor.select({ anchor: 18, head: 18 });
      ui.fireEvent.press('{', { ctrl: true, shift: true });
      ui.frame();
      expect(editor.foldedLines).toEqual([1]);
      expect(editor.positionOf(editor.main.head)).toEqual({ line: 1, column: 15 });
      expect(ui.getByRole('status').properties.get('text')).toBe('2 lines folded');
      ui.fireEvent.press('}', { ctrl: true, shift: true });
      expect(editor.foldedLines).toEqual([]);
      ui.fireEvent.press('[', { ctrl: true, alt: true });
      expect(editor.foldedLines).toEqual([1]);
      ui.fireEvent.press(']', { ctrl: true, alt: true });
      expect(editor.foldedLines).toEqual([]);
      // Without Shift they are the keys that indent.
      ui.fireEvent.press(']', { ctrl: true });
      expect(editor.text).toContain('function a() {  \n');
    });

    it('is the application’s to do, by line', () => {
      const { ui, node, editor } = mount({ value: CODE });
      expect(editor.fold(1)).toBe(true);
      expect(editor.fold(1)).toBe(false);
      expect(editor.fold(4)).toBe(false);
      expect(editor.fold(99)).toBe(false);
      editor.revealLine(3);
      expect(editor.foldedLines).toEqual([]);
      expect(editor.run('foldAll')).toBe(true);
      expect(editor.unfold(1)).toBe(true);
      ui.frame();
      expect(numbered(node)).toHaveLength(5);
    });

    it('finds and replaces in what is folded away, and opens it to show a match', () => {
      const { ui, editor } = mount({ value: CODE });
      editor.fold(1);
      expect(editor.find.search('c()', { matchCase: true })).toBe(1);
      ui.frame();
      expect(editor.foldedLines).toEqual([1]);
      editor.find.replaceAll!('dd()');
      expect(editor.text).toContain('  dd();');
      expect(editor.foldedLines).toEqual([1]);
      expect(editor.find.search('dd', { matchCase: true })).toBe(1);
      editor.find.activate(0);
      expect(editor.foldedLines).toEqual([]);
    });

    it('is not there when it is turned off', () => {
      const folding = new BehaviorSubject(true);
      const { ui, node, editor } = mount({ value: CODE, folding });
      editor.fold(1);
      folding.next(false);
      ui.frame();
      expect(numbered(node)).toHaveLength(5);
      expect(ui.getVisibleBox(gutterOf(node)).width).toBe(40);
      expect(editor.fold(1)).toBe(false);
      expect(editor.run('fold')).toBe(false);
    });
  });

  describe('completing', () => {
    const NAMES = [
      { label: 'total', detail: 'number' },
      { label: 'toFixed', insert: 'toFixed(2)' },
      { label: 'order' }
    ];
    const options = (ui: Rendered): UiNode[] => (ui.queryByRole('listbox') === null ? [] : ui.getAllByRole('option'));
    const listed = (ui: Rendered): unknown[] => options(ui).map(option => option.properties.get('label'));
    const lit = (ui: Rendered): unknown[] =>
      options(ui)
        .filter(option => (option.properties.get('states') as string[]).includes('selected'))
        .map(option => option.properties.get('label'));
    /** A key at a time, as people type. */
    const type = (ui: Rendered, text: string): void => {
      for (const key of text) ui.fireEvent.type(key);
    };

    function open(props: EditorProps = {}): Mounted {
      const made = mount({ completions: () => NAMES, language: typescriptLanguage, ...props });
      made.ui.fireEvent.focus(made.node);
      return made;
    }

    it('lists what a word can be as it is typed, and writes the one its keys are on', () => {
      const { ui, node, editor } = open({ value: 'x = ' });
      editor.select({ anchor: 4, head: 4 });
      type(ui, 't');
      ui.frame();
      expect(listed(ui)).toEqual(['total', 'toFixed']);
      expect(node.properties.get('role')).toBe('combobox');
      expect(node.properties.get('activeDescendant')).toBe(ui.getAllByRole('option')[0]);
      type(ui, 'o');
      ui.fireEvent.press('ArrowDown');
      ui.frame();
      expect(lit(ui)).toEqual(['toFixed']);
      ui.fireEvent.press('Enter');
      ui.frame();
      expect(editor.text).toBe('x = toFixed(2)');
      expect(editor.main).toMatchObject({ anchor: 14, head: 14 });
      expect(listed(ui)).toEqual([]);
      expect(node.properties.get('role')).toBe('textbox');
      ui.fireEvent.press('z', { ctrl: true });
      expect(editor.text).toBe('x = to');
    });

    it('asks once a word, and again for the next', () => {
      const asked: string[] = [];
      const { ui } = open({
        completions: ({ word, before, line, column }) => {
          asked.push(`${word}|${before}|${line}:${column}`);
          return NAMES;
        }
      });
      type(ui, 'to or');
      expect(asked).toEqual(['t|t|1:2', 'o|to o|1:5']);
    });

    it('opens after a dot, and at Ctrl+Space with nothing typed', () => {
      const { ui, editor } = open({ value: 'order' });
      editor.select({ anchor: 5, head: 5 });
      type(ui, '.');
      ui.frame();
      expect(listed(ui)).toEqual(['total', 'toFixed', 'order']);
      ui.fireEvent.press('Escape');
      ui.frame();
      expect(listed(ui)).toEqual([]);
      ui.fireEvent.press(' ', { ctrl: true });
      ui.frame();
      expect(listed(ui)).toHaveLength(3);
      ui.fireEvent.press('Tab');
      expect(editor.text).toBe('order.total');
    });

    it('shows a slow answer for the word as it then is, and drops one nobody waits for', async () => {
      const answers: ((all: typeof NAMES) => void)[] = [];
      const signals: AbortSignal[] = [];
      const { ui } = open({
        completions: ({ signal }) => {
          signals.push(signal);
          return new Promise(resolve => answers.push(resolve as never));
        }
      });
      type(ui, 't');
      type(ui, 'of');
      answers[0](NAMES);
      await Promise.resolve();
      ui.frame();
      expect(listed(ui)).toEqual(['toFixed']);
      type(ui, ' o');
      expect(signals.map(signal => signal.aborted)).toEqual([true, false]);
      ui.fireEvent.press('Escape');
      type(ui, ' ');
      answers[1](NAMES);
      await Promise.resolve();
      ui.frame();
      expect(listed(ui)).toEqual([]);
    });

    it('goes when the caret leaves the word, and comes back to a shorter one', () => {
      const { ui, editor } = open();
      type(ui, 'tota');
      ui.frame();
      expect(listed(ui)).toEqual(['total']);
      ui.fireEvent.press('Backspace');
      ui.fireEvent.press('Backspace');
      ui.frame();
      expect(listed(ui)).toEqual(['total', 'toFixed']);
      editor.select({ anchor: 0, head: 0 });
      ui.frame();
      expect(listed(ui)).toEqual([]);
    });

    it('keeps out of comments and strings, unless asked', () => {
      const { ui } = open();
      type(ui, '// to');
      ui.frame();
      expect(listed(ui)).toEqual([]);
      ui.fireEvent.press(' ', { ctrl: true });
      ui.frame();
      expect(listed(ui)).toEqual(['total', 'toFixed']);
    });

    it('completes at every caret with the same word', () => {
      const { ui, editor } = open({ value: 'a\nb' });
      editor.select([
        { anchor: 1, head: 1 },
        { anchor: 3, head: 3 }
      ]);
      type(ui, ' to');
      ui.frame();
      expect(listed(ui)).toEqual(['total', 'toFixed']);
      ui.fireEvent.press('Enter');
      expect(editor.text).toBe('a total\nb total');
    });

    it('shows eight at a time, and brings the one its keys are on into view', () => {
      const { ui } = open({ completions: () => Array.from({ length: 30 }, (_, i) => ({ label: `name${i}` })) });
      type(ui, 'name');
      ui.frame();
      expect(listed(ui)).toHaveLength(8);
      ui.fireEvent.press('ArrowUp');
      ui.frame();
      expect(lit(ui)).toHaveLength(1);
      expect(ui.getAllByRole('option').at(-1)!.properties.get('posInSet')).toBe(30);
      ui.fireEvent.press('ArrowDown');
      ui.frame();
      expect(lit(ui)).toEqual(['name0']);
    });

    it('is picked with the pointer, and leaves the keyboard with the editor', () => {
      const { ui, node, editor } = open();
      type(ui, 'to');
      ui.frame();
      ui.fireEvent.click(ui.getAllByRole('option')[1]);
      ui.frame();
      expect(editor.text).toBe('toFixed(2)');
      expect(ui.runtime.input.focus.focusedNode).toBe(node);
    });

    it('says when there is nothing, to somebody who asked, and leaves Enter to the text', () => {
      const { ui, editor } = open({ completions: () => [] });
      type(ui, 'q');
      ui.frame();
      expect(ui.queryByText('No suggestions')).toBeNull();
      ui.fireEvent.press(' ', { ctrl: true });
      ui.frame();
      expect(ui.queryByText('No suggestions')).not.toBeNull();
      ui.fireEvent.press('Enter');
      expect(editor.text).toBe('q\n');
    });

    it('offers the words of the file, the nearest first', () => {
      const { ui, editor } = open({ value: 'far fact\n\nfarther\nf', completions: wordCompletions });
      editor.select({ anchor: editor.text.length, head: editor.text.length });
      type(ui, 'a');
      ui.frame();
      expect(listed(ui).slice(0, 3)).toEqual(['farther', 'far', 'fact']);
    });

    it('goes on without a list when a source fails, and says so once', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { ui, editor } = open({
        completions: () => {
          throw new Error('no');
        }
      });
      type(ui, 'to to');
      expect(editor.text).toBe('to to');
      expect(error).toHaveBeenCalledTimes(1);
      error.mockRestore();
    });
  });

  it('tells the application when it loses focus', () => {
    const onBlur = vi.fn();
    const { ui, node } = mount({ value: 'one', onBlur });
    ui.fireEvent.focus(node);
    expect(onBlur).not.toHaveBeenCalled();
    ui.fireEvent.blur();
    expect(onBlur).toHaveBeenCalledTimes(1);
  });
});
