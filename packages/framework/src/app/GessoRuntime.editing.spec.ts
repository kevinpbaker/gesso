import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import {
  Box,
  Button,
  Column,
  Row,
  scrollPosition,
  EditableText,
  ScrollView,
  Text,
  type UiElement,
  type UiNode,
  UiNodeType,
  noKeyModifiers,
  type UiKeyModifiers,
  type UiTextChangeEvent,
  type EditingState,
  type CanvasHost,
  UiManualFrameClock
} from 'gesso-core';
import { editorOf, scrollbarThumb } from 'gesso-core/internal';
import { GessoRuntime } from './GessoRuntime';

/** 7px per character, so caret x is 7 × offset in the default 14px font. */
function mockCanvas(): CanvasHost {
  const ctx: Record<string, unknown> = {};
  for (const m of [
    'save',
    'restore',
    'translate',
    'scale',
    'rotate',
    'setTransform',
    'clearRect',
    'fillRect',
    'strokeRect',
    'beginPath',
    'moveTo',
    'lineTo',
    'arcTo',
    'closePath',
    'rect',
    'clip',
    'fill',
    'stroke',
    'fillText',
    'drawImage'
  ])
    ctx[m] = vi.fn();
  ctx.measureText = vi.fn((t: string) => ({ width: String(t).length * 7 }));
  Object.assign(ctx, {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '14px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic'
  });
  return { width: 800, height: 600, getContext: () => ctx as unknown as CanvasRenderingContext2D };
}

const mods = (partial: Partial<UiKeyModifiers>): UiKeyModifiers => ({ ...noKeyModifiers(), ...partial });

function mount(root: UiElement) {
  let clock!: UiManualFrameClock;
  const states: (EditingState | null)[] = [];
  const runtime = new GessoRuntime({
    root,
    canvas: mockCanvas(),
    width: 800,
    height: 600,
    clock: cb => (clock = new UiManualFrameClock(cb))
  });
  runtime.onEditingState(state => states.push(state));
  runtime.start();
  const tick = (): void => {
    if (clock.isPending) {
      clock.tick(16);
    }
  };
  tick();
  const find = (type: UiNodeType, from: UiNode = runtime.debugRoot()): UiNode => {
    const visit = (node: UiNode): UiNode | null => {
      if (node.type === type) {
        return node;
      }
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        const found = visit(child);
        if (found !== null) {
          return found;
        }
      }
      return null;
    };
    const found = visit(from);
    if (found === null) {
      throw new Error(`No ${type} node.`);
    }
    return found;
  };
  const field = find(UiNodeType.EditableText);
  const model = () => editorOf(field)!;
  const type = (text: string): void => {
    for (const character of text) {
      runtime.input.keyboard.keyDown(character);
      runtime.input.keyboard.keyUp(character);
    }
  };
  const key = (name: string, modifiers: UiKeyModifiers = noKeyModifiers()) =>
    runtime.input.keyboard.keyDown(name, modifiers);
  const press = (x: number, y: number, modifiers: UiKeyModifiers = noKeyModifiers()): void => {
    runtime.input.pointer.pointerDown(x, y, 1, modifiers);
    runtime.input.pointer.pointerUp(x, y, 0, modifiers);
  };
  return { runtime, clock, tick, states, field, model, type, key, press, find };
}

describe('GessoRuntime editing', () => {
  it('focuses an editable on press and places the caret at the nearest boundary', () => {
    const { runtime, field, model, press } = mount(Column(EditableText({ value: 'hello' })));
    press(7 * 2 + 3, 5);
    expect(runtime.input.focus.focusedNode).toBe(field);
    expect(model().focused).toBe(true);
    expect(model().focus).toBe(2);
    press(7 * 2 + 4, 5, mods({ shift: true }));
    expect(model().start).toBe(2);
    expect(model().end).toBe(3);
  });

  it('types through key presses when no shell proxy supplies text, and reports each change', () => {
    const changes: string[] = [];
    const { runtime, field, model, press, type, tick } = mount(
      Column(
        { x: 'start' },
        EditableText({ value: 'ab', onInput: (event: UiTextChangeEvent) => changes.push(event.value) })
      )
    );
    press(13, 5);
    expect(model().focus).toBe(2);
    type('cd');
    expect(model().text).toBe('abcd');
    expect(changes).toEqual(['abc', 'abcd']);
    // The text is content and layout: the field is as wide as the new text.
    tick();
    expect(runtime.debugLayoutBox(field).width).toBe(28);
  });

  it('edits with the keyboard: arrows, shift-select, Backspace, Home/End, select all, undo and redo', () => {
    const { model, press, type, key } = mount(Column(EditableText({ value: '' })));
    press(0, 5);
    type('hello');
    key('ArrowLeft');
    key('ArrowLeft');
    expect(model().focus).toBe(3);
    key('Backspace');
    expect(model().text).toBe('helo');
    key('End');
    type('!');
    expect(model().text).toBe('helo!');
    key('Home');
    key('ArrowRight', mods({ shift: true }));
    key('ArrowRight', mods({ shift: true }));
    expect(model().selectedText).toBe('he');
    type('J');
    expect(model().text).toBe('Jlo!');
    key('z', mods({ ctrl: true }));
    expect(model().text).toBe('helo!');
    key('y', mods({ ctrl: true }));
    expect(model().text).toBe('Jlo!');
    key('a', mods({ ctrl: true }));
    expect(model().selectedText).toBe('Jlo!');
  });

  it('moves the caret through typed spaces, including trailing ones', () => {
    const { runtime, press, type, tick, states } = mount(
      Column({ x: 'start' }, EditableText({ value: '', width: 200 }))
    );
    press(0, 5);
    type('a');
    tick();
    type(' ');
    tick();
    type(' ');
    tick();
    const carets = states.filter(state => state !== null).map(state => state!.caret.x);
    // 7px per character: after 'a', 'a ', 'a  '.
    expect(carets).toEqual([7, 14, 21]);
    type('b');
    tick();
    expect(runtime.editingState!.caret.x).toBe(28);
    // Clicking past the trailing spaces lands after them.
    type(' ');
    tick();
    press(200, 5);
    expect(runtime.input.editing.state()!.selectionStart).toBe(5);
  });

  it('marks handled editing keys default-prevented and leaves Enter to the app in a single-line field', () => {
    const { key, press, model } = mount(Column(EditableText({ value: 'a' })));
    press(100, 5);
    expect(key('ArrowLeft').defaultPrevented).toBe(true);
    expect(key('Enter').defaultPrevented).toBe(false);
    expect(model().text).toBe('a');
  });

  it('inserts a newline on Enter in a multiline field and grows by a line', () => {
    const { runtime, field, key, press, model, tick } = mount(
      Column(EditableText({ value: 'a', multiline: true, width: 200 }))
    );
    tick();
    const before = runtime.debugLayoutBox(field).height;
    press(100, 5);
    expect(key('Enter').defaultPrevented).toBe(true);
    expect(model().text).toBe('a\n');
    tick();
    expect(runtime.debugLayoutBox(field).height).toBeCloseTo(before * 2, 5);
  });

  it('moves the caret vertically through wrapped lines, keeping its x', () => {
    // 'hello world again' at 7px/char wraps at 42px: hello / world / again.
    const { key, press, model } = mount(
      Column(EditableText({ value: 'hello world again', multiline: true, width: 42 }))
    );
    press(5, 5);
    key('Home');
    key('ArrowRight');
    key('ArrowRight');
    key('ArrowDown');
    expect(model().focus).toBe(8);
    key('ArrowDown');
    expect(model().focus).toBe(14);
    key('ArrowDown');
    expect(model().focus).toBe(17);
    key('ArrowUp');
    key('ArrowUp');
    key('ArrowUp');
    expect(model().focus).toBe(0);
  });

  it('takes text from beforeinput when a proxy is the text source, and not from printable keys', () => {
    const { runtime, press, type, model } = mount(Column(EditableText({ value: '' })));
    runtime.setTextInputSource('proxy');
    press(0, 5);
    type('x');
    expect(model().text).toBe('');
    expect(runtime.input.editing.beforeInput('insertText', 'x')).toBe(true);
    expect(model().text).toBe('x');
    runtime.input.editing.beforeInput('deleteContentBackward', null);
    expect(model().text).toBe('');
    // Navigation and shortcuts still come from the keys.
    runtime.input.editing.beforeInput('insertText', 'abc');
    runtime.input.keyboard.keyDown('ArrowLeft');
    expect(model().focus).toBe(2);
  });

  /**
   * The gap between the worker focusing an editable and the proxy taking
   * DOM focus: a key typed inside it reaches the canvas, and no
   * `beforeinput` will follow it. The shell says so, and the key is
   * inserted here — the keys a quick typist lost after the first one.
   */
  it('inserts a key the shell says no text will follow, even with a proxy as the source', () => {
    const { runtime, press, model } = mount(Column(EditableText({ value: '' })));
    runtime.setTextInputSource('proxy');
    press(0, 5);

    runtime.input.keyboard.keyDown('a', mods({}), false);
    expect(model().text).toBe('a');
    // Through the proxy the text follows, and the key is not text.
    runtime.input.keyboard.keyDown('b', mods({}), true);
    expect(model().text).toBe('a');
    // A chord is a command wherever it came from.
    runtime.input.keyboard.keyDown('c', mods({ ctrl: true }), false);
    expect(model().text).toBe('a');
    // Said nothing about: the source decides, as before.
    runtime.input.keyboard.keyDown('d', mods({}));
    expect(model().text).toBe('a');
  });

  it('composes through the IME: updates replace in place, the commit lands once and undoes as one', () => {
    const changes: string[] = [];
    const { runtime, press, model } = mount(
      Column(EditableText({ value: 'a', onInput: (event: UiTextChangeEvent) => changes.push(event.value) }))
    );
    runtime.setTextInputSource('proxy');
    press(100, 5);
    const editing = runtime.input.editing;
    editing.compositionStart();
    editing.compositionUpdate('n', 1);
    editing.compositionUpdate('ni', 2);
    expect(model().text).toBe('ani');
    expect(model().composing).toBe(true);
    expect(runtime.input.editing.state()?.composing).toBe(true);
    editing.compositionEnd('你');
    expect(model().text).toBe('a你');
    expect(model().composing).toBe(false);
    expect(changes).toEqual(['a你']);
    runtime.input.keyboard.keyDown('z', mods({ ctrl: true }));
    expect(model().text).toBe('a');
  });

  it('reports a commit that is what the composition already showed', () => {
    // Pick the candidate on screen and the commit is the last update:
    // the text with the composition in it already says it, and the
    // commit was compared with that, so no input was reported and an
    // application holding the text never heard of it.
    const changes: string[] = [];
    const { runtime, press } = mount(
      Column(EditableText({ value: 'a', onInput: (event: UiTextChangeEvent) => changes.push(event.value) }))
    );
    runtime.setTextInputSource('proxy');
    press(100, 5);
    const editing = runtime.input.editing;
    editing.compositionStart();
    editing.compositionUpdate('か', 1);
    editing.compositionEnd('か');
    expect(changes).toEqual(['aか']);
    // A cancelled composition changes nothing, and says nothing.
    editing.compositionStart();
    editing.compositionUpdate('k', 1);
    editing.compositionEnd('');
    expect(changes).toEqual(['aか']);
  });

  it('pastes, folding newlines into spaces in a single-line field', () => {
    const { runtime, press, model } = mount(Column(EditableText({ value: '' })));
    press(0, 5);
    runtime.input.editing.paste('one\ntwo');
    expect(model().text).toBe('one two');
  });

  it('lets a beforeinput listener reject an edit', () => {
    const { press, type, model } = mount(
      Column(
        EditableText({
          value: '',
          onBeforeInput: event => {
            if (event.data !== null && /\D/.test(event.data)) {
              event.preventDefault();
            }
          }
        })
      )
    );
    press(0, 5);
    type('1a2');
    expect(model().text).toBe('12');
  });

  describe('a correction, which names the word it replaces', () => {
    const teh = { start: 2, end: 5, text: 'teh' };

    it('replaces the word where it stands and leaves the caret where it was', () => {
      const values: string[] = [];
      const { runtime, press, model } = mount(
        Column(EditableText({ value: 'a teh zz', onInput: event => values.push(event.value) }))
      );
      press(100, 5);
      runtime.input.editing.beforeInput('insertReplacementText', 'the', teh);
      expect(model().text).toBe('a the zz');
      expect(model().focus).toBe(8);
      runtime.input.editing.beforeInput('insertReplacementText', 'their', { ...teh, text: 'the' });
      expect(model().text).toBe('a their zz');
      expect(model().focus).toBe(10);
      expect(values).toEqual(['a the zz', 'a their zz']);
      runtime.input.editing.beforeInput('historyUndo', null);
      expect(model().text).toBe('a the zz');
    });

    it('is dropped when the text there has changed since', () => {
      const { runtime, press, model } = mount(Column(EditableText({ value: 'a tea zz' })));
      press(100, 5);
      runtime.input.editing.beforeInput('insertReplacementText', 'the', teh);
      expect(model().text).toBe('a tea zz');
      expect(model().focus).toBe(8);
    });

    it('can be refused by a listener, told which word it would replace', () => {
      const heard: unknown[] = [];
      const { runtime, press, model } = mount(
        Column(
          EditableText({
            value: 'a teh',
            onBeforeInput: event => {
              heard.push(event.replaces);
              event.preventDefault();
            }
          })
        )
      );
      press(100, 5);
      runtime.input.editing.beforeInput('insertReplacementText', 'the', teh);
      expect(heard).toEqual([teh]);
      expect(model().text).toBe('a teh');
    });

    it('leaves a read-only field alone', () => {
      const { runtime, press, model } = mount(Column(EditableText({ value: 'a teh', readOnly: true })));
      press(100, 5);
      runtime.input.editing.beforeInput('insertReplacementText', 'the', teh);
      expect(model().text).toBe('a teh');
    });

    it('does not reach into an atomic run', () => {
      const { runtime, press, model } = mount(
        Column(EditableText({ value: 'a teh', spans: [{ text: 'a ' }, { text: 'teh', atomic: true }] }))
      );
      press(100, 5);
      runtime.input.editing.beforeInput('insertReplacementText', 'the', teh);
      expect(model().text).toBe('a teh');
    });
  });

  it('allows selection but no edits in a read-only field', () => {
    const { press, type, key, model } = mount(Column(EditableText({ value: 'abc', readOnly: true })));
    press(100, 5);
    type('x');
    key('Backspace');
    expect(model().text).toBe('abc');
    key('a', mods({ ctrl: true }));
    expect(model().selectedText).toBe('abc');
  });

  it('follows a controlled value without disturbing the caret, and takes a new value from outside', () => {
    const value$ = new BehaviorSubject('ab');
    const { press, type, model, tick } = mount(
      Column(EditableText({ value: value$, onInput: (event: UiTextChangeEvent) => value$.next(event.value) }))
    );
    press(7, 5);
    type('X');
    expect(value$.value).toBe('aXb');
    tick();
    expect(model().text).toBe('aXb');
    expect(model().focus).toBe(2);
    value$.next('zz');
    tick();
    expect(model().text).toBe('zz');
    expect(model().focus).toBe(2);
  });

  /**
   * An app that keeps its state in a worker of its own hands a value back
   * a few keys after it was typed. `late` keeps what the field reported,
   * for the spec to hand back when it likes.
   */
  function mountLate(start = 'ab') {
    const value$ = new BehaviorSubject(start);
    const late: string[] = [];
    const app = mount(
      Column(EditableText({ value: value$, width: 200, onInput: (event: UiTextChangeEvent) => late.push(event.value) }))
    );
    app.press(190, 5);
    const answer = (value = late.shift()!): void => {
      value$.next(value);
      app.tick();
    };
    return { ...app, late, answer };
  }

  it('keeps the order of letters typed while the app is still handing back the ones before', () => {
    const { type, model, late, answer } = mountLate();
    type('zq');
    answer('abz');
    expect(model().text).toBe('abzq');
    expect(model().focus).toBe(4);
    answer('abzq');
    type('7');
    expect(model().text).toBe('abzq7');
    expect(late.at(-1)).toBe('abzq7');
    answer('abzq7');
    expect(model().text).toBe('abzq7');
    expect(model().focus).toBe(5);
  });

  it('loses no letter typed between two late values', () => {
    const { type, model, late, answer } = mountLate();
    type('zq');
    answer('abz');
    type('7');
    expect(late.at(-1)).toBe('abzq7');
    answer('abzq');
    answer('abzq7');
    expect(model().text).toBe('abzq7');
  });

  it('takes a late value for the same text typed twice as the older of the two', () => {
    const { type, key, model, answer } = mountLate();
    type('zq');
    key('Backspace');
    answer();
    answer();
    expect(model().text).toBe('abz');
    type('7');
    answer();
    expect(model().text).toBe('abz7');
    expect(model().focus).toBe(4);
  });

  it('keeps undo and an open composition through a late value', () => {
    const { runtime, type, key, model, answer } = mountLate();
    type('zq');
    answer();
    key('z', mods({ ctrl: true }));
    key('z', mods({ meta: true }));
    expect(model().text).toBe('ab');
    type('xy');
    runtime.input.editing.compositionStart();
    runtime.input.editing.compositionUpdate('に');
    answer('abx');
    expect(model().text).toBe('abxyに');
    expect(model().composing).toBe(true);
    runtime.input.editing.compositionEnd('に');
    expect(model().text).toBe('abxyに');
  });

  it('takes a value the app changed at once, and one it set back to what was typed before once typing rests', () => {
    vi.useFakeTimers();
    try {
      const { type, model, tick, answer } = mountLate('');
      type('120');
      answer('99');
      expect(model().text).toBe('99');
      type('0');
      answer('990');
      type('00');
      // A limit that puts back what the field held a moment ago, which nothing tells from a late value.
      answer('9900');
      expect(model().text).toBe('99000');
      for (let i = 0; i < 3; i++) {
        vi.advanceTimersByTime(600);
        tick();
      }
      expect(model().text).toBe('9900');
      expect(model().focus).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes a held value when the field is left', () => {
    const { runtime, type, model, answer, tick } = mountLate();
    type('zq');
    answer('abz');
    expect(model().text).toBe('abzq');
    runtime.input.focus.blur();
    tick();
    expect(model().text).toBe('abz');
  });

  describe('an app that answers each change late, as one on another thread does', () => {
    function late() {
      const value$ = new BehaviorSubject('ab');
      const told: string[] = [];
      const ui = mount(
        Column(EditableText({ value: value$, onInput: (event: UiTextChangeEvent) => told.push(event.value) }))
      );
      ui.press(14, 5);
      const answer = (): void => {
        value$.next(told.shift()!);
        ui.tick();
      };
      return { ...ui, value$, told, answer };
    }

    it('keeps what was typed since, and the caret after it', () => {
      const { type, model, told, answer } = late();
      type('zq');
      answer();
      expect(model().text).toBe('abzq');
      expect(model().focus).toBe(4);
      answer();
      type('7');
      expect(model().text).toBe('abzq7');
      expect(model().focus).toBe(5);
      answer();
      expect(told).toEqual([]);
      expect(model().text).toBe('abzq7');
    });

    it('keeps the undo history', () => {
      const { type, key, model, answer } = late();
      type('zq');
      answer();
      answer();
      key('z', mods({ ctrl: true }));
      expect(model().text).toBe('ab');
    });

    it('still takes a value of the app’s own, and an old text once it has answered', () => {
      const { type, model, value$, tick, answer } = late();
      type('zq');
      value$.next('other');
      tick();
      expect(model().text).toBe('other');
      value$.next('abz');
      tick();
      expect(model().text).toBe('abz');
      answer();
      expect(model().text).toBe('abz');
    });
  });

  it('selects a word on double-click and the line on triple-click', () => {
    const { runtime, model } = mount(Column(EditableText({ value: 'one two three' })));
    const down = () => runtime.input.pointer.pointerDown(7 * 5, 5, 1, noKeyModifiers());
    const up = () => runtime.input.pointer.pointerUp(7 * 5, 5, 0, noKeyModifiers());
    down();
    up();
    down();
    up();
    expect(model().selectedText).toBe('two');
    down();
    up();
    expect(model().selectedText).toBe('one two three');
  });

  it('extends the selection while dragging', () => {
    const { runtime, model } = mount(Column(EditableText({ value: 'hello' })));
    runtime.input.pointer.pointerDown(7, 5, 1, noKeyModifiers());
    runtime.input.pointer.pointerMove(7 * 4, 5, 1, noKeyModifiers());
    expect(model().anchor).toBe(1);
    expect(model().focus).toBe(4);
    runtime.input.pointer.pointerUp(7 * 4, 5, 0, noKeyModifiers());
    runtime.input.pointer.pointerMove(0, 5, 0, noKeyModifiers());
    expect(model().focus).toBe(4);
  });

  it('reports the editing state to the shell on focus, after edits, and null on blur', () => {
    const { runtime, states, press, type, tick, find } = mount(
      Column({ gap: 10 }, EditableText({ value: 'ab', padding: 4 }), Button({ width: 40, height: 20 }))
    );
    expect(states).toEqual([]);
    press(100, 5);
    tick();
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({ text: 'ab', selectionStart: 2, selectionEnd: 2, multiline: false });
    // Caret at the end of 'ab' inside 4px of padding: x = 4 + 14; height is the 14px font's 20px line.
    expect(states[0]!.caret.x).toBeCloseTo(18, 5);
    expect(states[0]!.caret.y).toBe(4);
    expect(states[0]!.caret.height).toBe(20);
    type('c');
    tick();
    expect(states[1]).toMatchObject({ text: 'abc', selectionStart: 3 });
    const button = find(UiNodeType.Button);
    runtime.input.focus.focus(button);
    tick();
    expect(states[2]).toBeNull();
    expect(runtime.editingState).toBeNull();
  });

  it('blinks the caret only while a field with a collapsed selection has focus', () => {
    const { runtime, press, key } = mount(Column(EditableText({ value: 'ab' })));
    expect(runtime.input.editing.nextCaretChange(1000)).toBeUndefined();
    press(100, 5);
    expect(runtime.input.editing.nextCaretChange(1000)).toBeGreaterThan(1000);
    key('a', mods({ ctrl: true }));
    expect(runtime.input.editing.nextCaretChange(1000)).toBeUndefined();
    key('End');
    runtime.setVisible(false);
    expect(runtime.input.editing.nextCaretChange(1000)).toBeUndefined();
    runtime.setVisible(true);
    expect(runtime.input.editing.nextCaretChange(1000)).toBeDefined();
  });

  it('counts the marks of the caret’s blink as the caret’s own, and no other', () => {
    vi.useFakeTimers();
    try {
      const { press, type, tick, find, model } = mount(Column(EditableText({ value: 'ab' })));
      const field = find(UiNodeType.EditableText);
      press(100, 5);
      tick();
      // What marked the field besides its caret: what a renderer that keeps its pixels compares.
      const others = (): number => field.dirtyMarks - model().caretMarks;
      const before = others();
      const blinks = model().caretMarks;
      for (let i = 0; i < 3; i++) {
        vi.advanceTimersByTime(600);
        tick();
      }
      expect(model().caretMarks).toBeGreaterThan(blinks);
      expect(others()).toBe(before);
      type('c');
      tick();
      expect(others()).toBeGreaterThan(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('moves focus on with Tab and shows the text cursor over a field', () => {
    const { runtime, press, key, find, tick } = mount(
      Column({ gap: 10 }, EditableText({ value: 'ab' }), Button({ width: 40, height: 20 }))
    );
    press(100, 5);
    key('Tab');
    expect(runtime.input.focus.focusedNode).toBe(find(UiNodeType.Button));
    runtime.input.pointer.pointerMove(5, 5, 0, noKeyModifiers());
    tick();
    expect(runtime.cursor).toBe('text');
  });

  it('scrolls the caret into view inside a scroll container', () => {
    // Eight 20px lines in a 40px viewport: End goes to the last line.
    const lines = Array.from({ length: 8 }, (_, i) => `line ${i}`).join('\n');
    const { press, key, tick, find } = mount(
      Column(
        ScrollView({ height: 40, width: 200 }, EditableText({ value: lines, multiline: true })),
        Text({ text: 'x' })
      )
    );
    press(5, 5);
    key('End', mods({ ctrl: true }));
    tick();
    const scroller = find(UiNodeType.ScrollView);
    expect(scroller.properties.get('scrollY')).toBeGreaterThan(0);
  });

  it('scrolls its own text so the caret stays inside a field narrower than its line', () => {
    // 26 characters at 7px in a 70px field: ten fit, the caret is at 182.
    const { runtime, field, model, press, key, tick } = mount(
      Column(EditableText({ value: 'abcdefghijklmnopqrstuvwxyz', width: 70 }))
    );
    press(5, 5);
    key('End');
    tick();
    expect(model().focus).toBe(26);
    const scroll = runtime.explain(field).scroll!;
    expect(scroll.contentWidth).toBe(182);
    // Far enough that the caret at the end of the text is the last
    // pixel inside the box, and no further.
    expect(scroll.scrollX).toBe(182 + 1 - 70);
    // Home brings it back to the start of the line.
    key('Home');
    tick();
    expect(runtime.explain(field).scroll!.scrollX).toBe(0);
  });

  it("reads a press through the field's own scroll, and keeps the shell caret inside the box", () => {
    const { runtime, field, model, press, key, tick, states } = mount(
      Column(EditableText({ value: 'abcdefghijklmnopqrstuvwxyz', width: 70 }))
    );
    press(5, 5);
    key('End');
    tick();
    // 60px into a field scrolled by 113 is the boundary nearest 173.
    press(60, 5);
    expect(model().focus).toBe(25);
    const box = runtime.debugLayoutBox(field);
    const caret = states[states.length - 1]!.caret;
    expect(caret.x).toBeGreaterThanOrEqual(box.x);
    expect(caret.x).toBeLessThan(box.x + box.width);
  });

  it('clips a field to its box and scrolls nothing when the text fits', () => {
    const { runtime, field, key, press, tick } = mount(Column(EditableText({ value: 'ab', width: 70 })));
    press(5, 5);
    key('End');
    tick();
    expect(runtime.explain(field).state.clips).toBe(true);
    expect(runtime.explain(field).scroll!.scrollX).toBe(0);
  });

  it('scrolls a tall field on the wheel, without moving the caret', () => {
    // A hundred 20px lines in a 200px field.
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n');
    const { runtime, field, model, press, tick } = mount(
      Column(EditableText({ value: lines, multiline: true, width: 300, height: 200 }))
    );
    press(5, 5);
    const caret = model().focus;
    runtime.input.wheel.wheel(50, 50, 0, 120);
    tick();
    expect(runtime.explain(field).scroll!.scrollY).toBe(120);
    expect(model().focus).toBe(caret);

    // The wheel stops where Ctrl+End's caret-follow would, and no
    // further: the text's height past the box, and a caret's width.
    runtime.input.wheel.wheel(50, 50, 0, 100_000);
    tick();
    const wheeled = runtime.explain(field).scroll!.scrollY;
    const { contentHeight } = runtime.explain(field).scroll!;
    expect(wheeled).toBe(contentHeight - 200 + 1);
    runtime.input.wheel.wheel(50, 50, 0, -100_000);
    tick();
    expect(runtime.explain(field).scroll!.scrollY).toBe(0);
  });

  it('chains a wheel its field has no room for to the scroll container around it', () => {
    const { runtime, find, tick } = mount(
      Column(
        ScrollView(
          { height: 100, width: 200 },
          Column(EditableText({ value: 'one line', width: 150 }), Column({ height: 400 }))
        )
      )
    );
    runtime.input.wheel.wheel(5, 5, 0, 50);
    tick();
    expect(find(UiNodeType.ScrollView).properties.get('scrollY')).toBe(50);
  });

  it('scrolls an unwrapped field sideways on a horizontal wheel', () => {
    const { runtime, field, tick } = mount(Column(EditableText({ value: 'abcdefghijklmnopqrstuvwxyz', width: 70 })));
    const event = runtime.input.wheel.wheel(5, 5, 40, 0);
    tick();
    expect(event.consumed).toBe(true);
    expect(runtime.explain(field).scroll!.scrollX).toBe(40);
  });

  it('shows a multiline field its scrollbar while it scrolls, and a single-line one none', () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n');
    const { runtime, field, tick } = mount(
      Column(EditableText({ value: lines, multiline: true, width: 300, height: 200 }))
    );
    const record = runtime['engine'].recordFor(field)!;
    expect(record.scrollbarVisibleUntil).toBe(0);
    runtime.input.wheel.wheel(50, 50, 0, 120);
    tick();
    expect(record.scrollbarVisibleUntil).toBeGreaterThan(0);
    expect(runtime['engine'].nextScrollbarChange(0)).toBeDefined();

    const single = mount(Column(EditableText({ value: 'abcdefghijklmnopqrstuvwxyz', width: 70 })));
    single.runtime.input.wheel.wheel(5, 5, 40, 0);
    single.tick();
    expect(single.runtime['engine'].recordFor(single.field)!.scrollbarVisibleUntil).toBe(0);
  });

  it("drags a field's scrollbar once it shows, and leaves a press on the hidden one to the caret", () => {
    const lines = Array.from({ length: 100 }, (_, i) => `${'x'.repeat(50)} ${i}`).join('\n');
    const { runtime, field, model, press, tick } = mount(
      Column(EditableText({ value: lines, multiline: true, textWrap: 'none', width: 300, height: 200 }))
    );
    const record = runtime['engine'].recordFor(field)!;
    const hidden = scrollbarThumb(record, 'y')!;
    // Hidden, the thumb's band is the ends of lines like any other.
    press(hidden.thumb.x + 2, hidden.thumb.y + 2);
    expect(runtime.input.focus.focusedNode).toBe(field);
    expect(model().focus).toBeGreaterThan(0);
    expect(record.scrollY).toBe(0);

    runtime.input.wheel.wheel(50, 50, 0, 1);
    tick();
    const bar = scrollbarThumb(record, 'y')!;
    const caret = model().focus;
    runtime.input.pointer.pointerDown(bar.thumb.x + 2, bar.thumb.y + 2, 1, noKeyModifiers());
    runtime.input.pointer.pointerMove(bar.thumb.x + 2, bar.thumb.y + 42, 1, noKeyModifiers());
    runtime.input.pointer.pointerUp(bar.thumb.x + 2, bar.thumb.y + 42, 0, noKeyModifiers());
    tick();
    expect(record.scrollY).toBeGreaterThan(100);
    expect(model().focus).toBe(caret);
  });

  it('keeps a scroll container where it is when a press lands far down a tall field in it', () => {
    const lines = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
    const { runtime, find, model, press, tick } = mount(
      Column(ScrollView({ height: 100, width: 200 }, EditableText({ value: lines, multiline: true })))
    );
    const scroller = find(UiNodeType.ScrollView);
    runtime.input.wheel.wheel(5, 5, 0, 300);
    tick();
    expect(scroller.properties.get('scrollY')).toBe(300);
    // 50px down the viewport is 350px into the text: line 17.
    press(1, 50);
    tick();
    expect(model().focus).toBe(lines.indexOf('line 17'));
    expect(scroller.properties.get('scrollY')).toBe(300);
  });

  it("reports a field's own text scroll through scrollPosition, whatever scrolled it", () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n');
    const value = new BehaviorSubject(lines);
    const seen: number[] = [];
    const { runtime, press, key, tick } = mount(
      Column(
        EditableText({
          value,
          multiline: true,
          width: 300,
          height: 200,
          modifiers: [scrollPosition({ onChange: offset => seen.push(offset.y) })]
        })
      )
    );
    runtime.input.wheel.wheel(50, 50, 0, 120);
    tick();
    press(5, 5);
    key('End', mods({ ctrl: true }));
    tick();
    // Deleting the text pulls the offset back in on the next pass.
    value.next('short');
    tick();
    // The first is the first layout's, as for any container.
    expect(seen).toEqual([0, 120, seen[2], 0]);
    expect(seen[2]).toBeGreaterThan(1000);
  });

  it('keeps a scrollWith gutter in step with the field on the same frame', () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n');
    const leader = new BehaviorSubject<UiNode | null>(null);
    const { runtime, field, find, press, key, tick } = mount(
      Row(
        Box(
          { overflow: 'hidden', width: 40, height: 200, scrollWith: leader, scrollWithAxis: 'y' },
          Column({ height: 2400 })
        ),
        EditableText({ value: lines, multiline: true, width: 300, height: 200, ref: node => leader.next(node) })
      )
    );
    tick();
    const gutter = find(UiNodeType.Box);
    const offsets = (): [number, number] => [
      runtime['engine'].recordFor(field)!.scrollY,
      runtime['engine'].recordFor(gutter)!.scrollY
    ];
    runtime.input.wheel.wheel(100, 50, 0, 120);
    tick();
    expect(offsets()).toEqual([120, 120]);
    press(45, 5);
    key('End', mods({ ctrl: true }));
    tick();
    const [end] = offsets();
    expect(end).toBeGreaterThan(1000);
    expect(offsets()).toEqual([end, end]);
    // A wheel over the gutter scrolls the field, and the gutter with it.
    runtime.input.wheel.wheel(10, 50, 0, -end);
    tick();
    expect(offsets()).toEqual([0, 0]);
    // A horizontal scroll of the text leaves a y-only gutter alone.
    expect(runtime['engine'].recordFor(gutter)!.scrollX).toBe(0);
    // Nothing reveals a bar on the follower: what scrolls is the field.
    expect(runtime['engine'].recordFor(gutter)!.scrollbarVisibleUntil).toBe(0);
  });

  it('sizes an empty field by its placeholder', () => {
    const { runtime, field, tick } = mount(Column({ x: 'start' }, EditableText({ value: '', placeholder: 'Search…' })));
    tick();
    expect(runtime.debugLayoutBox(field).width).toBe(7 * 'Search…'.length);
  });
});
