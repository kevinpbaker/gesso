import { afterEach, describe, expect, it, vi } from 'vitest';

import { Column, EditableText, editorFor, UiManualFrameClock, type UiNode } from 'gesso-core';
import { EditingProxy, type EditingProxySink } from './EditingProxy';
import { FakeDocument, type FakeElement } from './EditingProxyTestUtils';
import { GessoRuntime } from './GessoRuntime';
import { mockCanvas } from './RuntimeTestUtils';

/**
 * A phone's keyboard, event by event as the browsers send them, through
 * the proxy to a runtime and back.
 *
 * The orders are read from the browsers' own code, since a phone is not
 * at hand: for Chrome on Android `ImeAdapterImpl.java`
 * (`deleteSurroundingText`, `sendCompositionToNative`,
 * `setEditableSelectionOffsets`) and Blink's `input_method_controller.cc`
 * (`DeleteSurroundingText`, `DeleteSelectionWithoutAdjustment`,
 * `InsertTextAndMoveCaret`); for Safari WebKit's `FrameSelection.cpp`
 * (`setSelectionWithoutUpdatingAppearance`). What Gboard asks of them,
 * and when, is in no code to be read.
 */

/** The deliveries between the page and a render worker, held until they are let go. */
class Line {
  private readonly held: (() => void)[] = [];
  constructor(private readonly slow: boolean) {}

  send(deliver: () => void): void {
    if (this.slow) {
      this.held.push(deliver);
    } else {
      deliver();
    }
  }

  /** Lets the first `count` through. */
  flush(count = Infinity): void {
    for (let i = 0; i < count && this.held.length > 0; i++) {
      this.held.shift()!();
    }
  }
}

const running: { dispose(): void }[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const one of running.splice(0)) one.dispose();
});

function phone(text: string, options: { coarse?: boolean; slow?: boolean; props?: Record<string, unknown> } = {}) {
  let clock!: UiManualFrameClock;
  let node!: UiNode;
  const runtime = new GessoRuntime({
    root: Column(
      { width: 400 },
      EditableText({
        multiline: true,
        ref: (n: UiNode | null) => void (n !== null && (node = n)),
        value: text,
        width: 300,
        ...options.props
      })
    ),
    canvas: mockCanvas(),
    width: 400,
    height: 300,
    clock: tick => (clock = new UiManualFrameClock(tick))
  });
  const doc = new FakeDocument();
  doc.coarse = options.coarse ?? true;
  const canvas = doc.createElement('canvas');
  doc.body.appendChild(canvas);
  canvas.focus();
  const up = new Line(options.slow ?? false);
  const down = new Line(options.slow ?? false);
  const { editing } = runtime.input;
  const heard: string[] = [];
  const sink: EditingProxySink = {
    beforeInput: (type, data, replaces) => {
      heard.push(replaces === undefined ? type : `${type} ${JSON.stringify(replaces.text)}`);
      up.send(() => editing.beforeInput(type, data, replaces));
    },
    select: (start, end) => {
      heard.push(`select ${start},${end}`);
      up.send(() => editing.moveSelection(start, end));
    },
    compositionStart: () => up.send(() => editing.compositionStart()),
    compositionUpdate: (said, caret) => up.send(() => editing.compositionUpdate(said, caret)),
    compositionEnd: said => up.send(() => editing.compositionEnd(said)),
    paste: (said, html) => up.send(() => editing.paste(said, html)),
    blur: () => {},
    // As a worker's shell and the platform adapter both do: a key of the keyboard's own goes no further.
    keyDown: event => {
      if (event.keyCode !== 229) {
        up.send(() => runtime.input.keyboard.keyDown(event.key, undefined, true));
      }
    }
  };
  const proxy = new EditingProxy(canvas as unknown as HTMLCanvasElement, sink);
  runtime.setTextInputSource('proxy');
  runtime.onEditingState(state => down.send(() => proxy.update(state)));
  runtime.start();
  running.push(runtime, proxy);
  let now = 0;
  const frame = (): void => {
    if (clock.isPending) clock.tick((now += 16));
  };
  /** Everything on its way arrives, both ways. */
  const settle = (): void => {
    up.flush();
    frame();
    down.flush();
    doc.dispatch('selectionchange');
    up.flush();
    frame();
    down.flush();
  };
  frame();
  runtime.input.focus.focus(node);
  editorFor(node).select(text.length);
  settle();
  const field = () => proxy.element as unknown as FakeElement;

  const key = { key: 'Unidentified', keyCode: 229 };
  return {
    runtime,
    doc,
    heard,
    frame,
    settle,
    up,
    down,
    field,
    node: () => node,
    caret: (at: number, to = at) => {
      editorFor(node).select(at, to);
      runtime.input.editing.select({ node, offset: at }, { node, offset: to });
      settle();
      heard.length = 0;
    },
    /** What the person sees: the text, with `|` for the caret or round what is selected. */
    seen: () => {
      const { text: said, start, end } = editorFor(node);
      return start === end
        ? `${said.slice(0, start)}|${said.slice(start)}`
        : `${said.slice(0, start)}|${said.slice(start, end)}|${said.slice(end)}`;
    },
    /** `InputConnection.deleteSurroundingText(before, 0)`: what Backspace is outside a composition. */
    deleteBefore: (before = 1) => {
      const at = field();
      at.dispatch('keydown', key);
      const end = at.selectionStart;
      const start = Math.max(0, end - before);
      if (start < end) {
        at.setSelectionRange(start, end);
        at.dispatch('beforeinput', { inputType: 'deleteContentBackward' });
        // Blink does not look at whether that was cancelled.
        at.value = at.value.slice(0, start) + at.value.slice(end);
        at.setSelectionRange(start, start);
        at.dispatch('input', { inputType: 'deleteContentBackward' });
      }
      at.dispatch('keyup', key);
    },
    /** `InputConnection.commitText`, outside a composition. */
    commit: (said: string) => {
      const at = field();
      at.dispatch('keydown', key);
      if (said !== '' || at.selectionStart !== at.selectionEnd) {
        at.dispatch('beforeinput', { inputType: 'insertText', data: said });
      }
      at.dispatch('keyup', key);
    },
    /** `InputConnection.setSelection`: no key, no input, and the news of it in a task of its own. */
    moveTo: (start: number, end = start) => field().setSelectionRange(start, end),
    told: () => doc.dispatch('selectionchange')
  };
}

describe('Backspace on an Android keyboard, outside a composition', () => {
  it('deletes the character before the caret, once for each press', () => {
    const page = phone('two bowls ');
    page.deleteBefore();
    page.settle();
    expect(page.seen()).toBe('two bowls|');
    page.deleteBefore();
    page.deleteBefore();
    page.settle();
    expect(page.seen()).toBe('two bow|');
    expect(page.field().value).toBe('two bow');
    expect(page.heard).toEqual(Array.from({ length: 3 }, () => 'deleteContentBackward'));
  });

  it('deletes in the middle of the text, and what is typed next goes there', () => {
    const page = phone('two bowls');
    page.caret(3);
    page.deleteBefore();
    page.commit('p');
    page.settle();
    expect(page.seen()).toBe('twp| bowls');
  });

  it('loses no press of a held key while the worker is still answering the one before', () => {
    const page = phone('two bowls', { slow: true });
    page.deleteBefore();
    page.deleteBefore();
    page.up.flush(1);
    page.frame();
    page.down.flush();
    // The page is told of one delete after it has seen two, and goes back one.
    expect(page.field().value).toBe('two bowl');
    page.deleteBefore();
    page.deleteBefore();
    page.told();
    page.settle();
    expect(page.seen()).toBe('two b|');
    expect(page.field().value).toBe('two b');
  });

  it('takes the whole word when the keyboard deletes one', () => {
    const page = phone('two bowls today');
    page.deleteBefore('today'.length);
    page.settle();
    expect(page.seen()).toBe('two bowls |');
    expect(page.heard).toEqual(['deleteContentBackward "today"']);
  });

  it('takes a whole emoji, however many characters it is', () => {
    const page = phone('ok 👍🏽');
    page.deleteBefore('👍🏽'.length);
    page.settle();
    expect(page.seen()).toBe('ok |');
  });

  it('deletes a selection, whichever way the keyboard says so', () => {
    const first = phone('two bowls today');
    first.caret(4, 9);
    first.commit('');
    first.settle();
    expect(first.seen()).toBe('two | today');

    const second = phone('two bowls today');
    second.caret(4, 9);
    // The way of a keyboard that knows only text before the caret.
    second.moveTo(9);
    second.deleteBefore(5);
    second.settle();
    expect(second.seen()).toBe('two | today');
  });

  it('is asked of the app first, and puts the page back to the text of an app that refuses', () => {
    vi.useFakeTimers();
    const page = phone('fixed', {
      props: { onBeforeInput: (event: { preventDefault(): void }) => event.preventDefault() }
    });
    page.deleteBefore();
    page.settle();
    expect(page.seen()).toBe('fixed|');
    expect(page.field().value).toBe('fixe');
    vi.advanceTimersByTime(300);
    expect(page.field().value).toBe('fixed');
  });

  it('is not deleted twice where the key has a name, as on an iPhone and every desktop', () => {
    const page = phone('two bowls');
    const at = page.field();
    at.dispatch('keydown', { key: 'Backspace', keyCode: 8 });
    expect(at.dispatch('beforeinput', { inputType: 'deleteContentBackward' }).defaultPrevented).toBe(true);
    page.settle();
    expect(page.seen()).toBe('two bowl|');
    expect(page.heard).toEqual([]);
  });

  it('leaves a delete inside a composition to the composition, on any machine', () => {
    const page = phone('', { coarse: false });
    const at = page.field();
    const during = { key: 'Process', keyCode: 229, isComposing: true };
    at.dispatch('keydown', { key: 'Process', keyCode: 229 });
    at.dispatch('compositionstart');
    at.value = 'に';
    at.setSelectionRange(1, 1);
    at.dispatch('input');
    at.dispatch('keydown', during);
    at.dispatch('beforeinput', { inputType: 'deleteContentBackward' });
    at.value = '';
    at.setSelectionRange(0, 0);
    at.dispatch('input');
    at.dispatch('compositionend', { data: '' });
    // The same key's delete, once the composition is over, has nothing left to do.
    at.dispatch('beforeinput', { inputType: 'deleteContentBackward' });
    page.settle();
    expect(page.seen()).toBe('|');
    expect(page.heard).toEqual([]);
  });
});

describe("moving the caret with a phone keyboard's space bar", () => {
  it('moves the caret the person sees, and types there', () => {
    const page = phone('two bowls');
    page.moveTo(8);
    page.told();
    page.moveTo(3);
    page.told();
    page.settle();
    expect(page.seen()).toBe('two| bowls');
    page.commit('!');
    page.settle();
    expect(page.seen()).toBe('two!| bowls');
  });

  it('types and deletes at the new place even before the browser has told of it', () => {
    const page = phone('two bowls');
    page.moveTo(3);
    page.commit('!');
    page.settle();
    expect(page.seen()).toBe('two!| bowls');
    page.moveTo(2);
    page.deleteBefore();
    page.settle();
    expect(page.seen()).toBe('t|o! bowls');
  });

  it('composes at the new place', () => {
    const page = phone('two bowls');
    page.moveTo(3);
    const at = page.field();
    at.dispatch('keydown', { key: 'Unidentified', keyCode: 229 });
    at.dispatch('compositionstart');
    at.value = 's';
    at.setSelectionRange(1, 1);
    at.dispatch('input');
    at.dispatch('compositionend', { data: 's' });
    page.settle();
    expect(page.seen()).toBe('twos| bowls');
  });

  it('is not pulled back by an answer to a place it has left', () => {
    const page = phone('two bowls', { slow: true });
    page.moveTo(8);
    page.told();
    page.up.flush();
    page.frame();
    page.moveTo(5);
    page.told();
    page.down.flush();
    expect(page.field().selectionStart).toBe(5);
    page.settle();
    expect(page.seen()).toBe('two b|owls');
    expect(page.field().selectionStart).toBe(5);
  });

  it('follows a selection the keyboard makes', () => {
    const page = phone('two bowls');
    page.moveTo(4, 9);
    page.told();
    page.settle();
    expect(page.seen()).toBe('two |bowls|');
  });

  it("goes by the runtime's caret after a committed composition, not where the browser left its own", () => {
    const page = phone('two bowls');
    const at = page.field();
    at.dispatch('keydown', { key: 'Unidentified', keyCode: 229 });
    at.dispatch('compositionstart');
    at.value = 'abc';
    at.setSelectionRange(3, 3);
    at.dispatch('input');
    at.dispatch('compositionend', { data: 'abc' });
    // Blink counts from the start of the emptied element.
    at.setSelectionRange(3, 3);
    page.told();
    page.settle();
    expect(page.seen()).toBe('two bowlsabc|');
    expect(page.heard).toEqual([]);
  });

  it('follows the finger again after a key that had nowhere to go', () => {
    vi.useFakeTimers();
    const tablet = phone('two bowls');
    // End, with the caret already there: the runtime has nothing to answer.
    tablet.field().dispatch('keydown', { key: 'End', keyCode: 35 });
    vi.advanceTimersByTime(300);
    tablet.moveTo(3);
    tablet.told();
    tablet.settle();
    expect(tablet.seen()).toBe('two| bowls');
    vi.useRealTimers();
  });

  it('leaves a move by a key to the key, and every move to the runtime at a desk', () => {
    const tablet = phone('two bowls');
    const at = tablet.field();
    at.dispatch('keydown', { key: 'ArrowUp', keyCode: 38 });
    at.setSelectionRange(0, 0);
    tablet.told();
    expect(tablet.heard).toEqual([]);

    const desk = phone('two bowls', { coarse: false });
    desk.moveTo(3);
    desk.told();
    desk.commit('!');
    desk.settle();
    expect(desk.seen()).toBe('two bowls!|');
    expect(desk.heard).toEqual(['insertText']);
  });
});
