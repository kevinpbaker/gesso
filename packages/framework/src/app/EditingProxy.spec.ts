import { describe, expect, it, vi } from 'vitest';

import type { EditingState } from 'gesso-core';
import { EditingProxy, replacementBetween, type EditingProxySink } from './EditingProxy';

/**
 * Just enough DOM for the proxy: elements with listeners, focus that
 * moves `activeElement` and fires blur/focus, a textarea's value and
 * selection, and a document with a body and a window. Vitest runs in
 * Node, and the proxy's contract with the DOM is exactly what these
 * specs pin.
 */
class FakeElement {
  readonly style: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, Set<(event: FakeEvent) => void>>();
  tabIndex = 0;
  value = '';
  selectionStart = 0;
  selectionEnd = 0;
  parent: FakeElement | null = null;
  readonly children: FakeElement[] = [];
  rect = { left: 100, top: 50, width: 800, height: 600 };

  constructor(
    readonly ownerDocument: FakeDocument,
    readonly tag: string
  ) {}

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  addEventListener(type: string, listener: (event: FakeEvent) => void): void {
    let set = this.listeners.get(type);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (event: FakeEvent) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string, init: Partial<FakeEvent> = {}): FakeEvent {
    const event = new FakeEvent(type, init);
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
    return event;
  }

  appendChild(child: FakeElement): void {
    child.parent = this;
    this.children.push(child);
  }

  remove(): void {
    if (this.parent !== null) {
      const index = this.parent.children.indexOf(this);
      if (index >= 0) {
        this.parent.children.splice(index, 1);
      }
      this.parent = null;
    }
  }

  getBoundingClientRect() {
    return this.rect;
  }

  selectionDirection: 'forward' | 'backward' | 'none' = 'none';

  setSelectionRange(start: number, end: number, direction: 'forward' | 'backward' | 'none' = 'none'): void {
    this.selectionStart = start;
    this.selectionEnd = end;
    this.selectionDirection = direction;
  }

  focus(): void {
    const previous = this.ownerDocument.activeElement;
    if (previous === this) {
      return;
    }
    this.ownerDocument.activeElement = this;
    previous?.dispatch('blur', { relatedTarget: this });
    this.dispatch('focus', { relatedTarget: previous });
  }

  blur(): void {
    if (this.ownerDocument.activeElement !== this) {
      return;
    }
    this.ownerDocument.activeElement = this.ownerDocument.body;
    this.dispatch('blur', { relatedTarget: null });
  }
}

class FakeEvent {
  defaultPrevented = false;
  inputType = '';
  data: string | null = null;
  relatedTarget: FakeElement | null = null;
  clipboardData: { getData(type: string): string; setData(type: string, value: string): void } | null = null;
  key = '';

  constructor(
    readonly type: string,
    init: Partial<FakeEvent>
  ) {
    Object.assign(this, init);
  }

  preventDefault(): void {
    this.defaultPrevented = true;
  }
}

class FakeDocument {
  readonly body: FakeElement;
  activeElement: FakeElement | null;
  readonly defaultView = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  focused = true;

  constructor() {
    this.body = new FakeElement(this, 'body');
    this.activeElement = this.body;
  }

  createElement(tag: string): FakeElement {
    return new FakeElement(this, tag);
  }

  hasFocus(): boolean {
    return this.focused;
  }
  /** The document's own listeners, which a `copy` reaches when nothing is selected. */
  private readonly events = new FakeElement(this, 'document');

  addEventListener(type: string, listener: (event: FakeEvent) => void): void {
    this.events.addEventListener(type, listener);
  }

  removeEventListener(type: string, listener: (event: FakeEvent) => void): void {
    this.events.removeEventListener(type, listener);
  }

  dispatch(type: string, init: Partial<FakeEvent> = {}): FakeEvent {
    return this.events.dispatch(type, init);
  }
}

function createSink(): EditingProxySink & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) =>
      void calls.push([name, ...args]);
  return {
    calls,
    beforeInput: record('beforeInput'),
    compositionStart: record('compositionStart'),
    compositionUpdate: record('compositionUpdate'),
    compositionEnd: record('compositionEnd'),
    paste: record('paste'),
    blur: record('blur'),
    keyDown: record('keyDown'),
    keyUp: record('keyUp')
  };
}

function setup() {
  const doc = new FakeDocument();
  const canvas = doc.createElement('canvas');
  doc.body.appendChild(canvas);
  canvas.focus();
  const sink = createSink();
  const proxy = new EditingProxy(canvas as unknown as HTMLCanvasElement, sink);
  const textarea = proxy.element as unknown as FakeElement;
  const state = (overrides: Partial<EditingState> = {}): EditingState => ({
    text: 'hello world',
    selectionStart: 5,
    selectionEnd: 5,
    caret: { x: 40, y: 20, width: 1, height: 17 },
    multiline: false,
    composing: false,
    ...overrides
  });
  return { doc, canvas, sink, proxy, textarea, state };
}

describe('EditingProxy', () => {
  it('creates a hidden textarea in the body that is not in the tab order', () => {
    const { doc, textarea } = setup();
    expect(textarea.tag).toBe('textarea');
    expect(textarea.parent).toBe(doc.body);
    expect(textarea.tabIndex).toBe(-1);
    expect(textarea.style.opacity).toBe('0');
    expect(textarea.attributes.get('autocomplete')).toBe('off');
  });

  it('holds back the browser menu the Menu key would open over the hidden textarea', () => {
    const { textarea } = setup();
    expect(textarea.dispatch('contextmenu').defaultPrevented).toBe(true);
  });

  it('takes focus from the canvas, mirrors the text and selection, and sits at the caret', () => {
    const { doc, proxy, textarea, state } = setup();
    proxy.update(state());
    expect(proxy.active).toBe(true);
    expect(doc.activeElement).toBe(textarea);
    expect(textarea.value).toBe('hello world');
    expect(textarea.selectionStart).toBe(5);
    expect(textarea.style.left).toBe('140px');
    expect(textarea.style.top).toBe('70px');
    expect(textarea.style.height).toBe('17px');
  });

  it("puts the textarea's caret at the end of the selection the runtime's caret is at", () => {
    // A screen reader reads the line the caret is on: a selection made
    // upwards has its caret at the start.
    const { proxy, textarea, state } = setup();
    proxy.update(state({ selectionStart: 2, selectionEnd: 8, selectionDirection: 'backward' }));
    expect([textarea.selectionStart, textarea.selectionEnd, textarea.selectionDirection]).toEqual([2, 8, 'backward']);
    proxy.update(state({ selectionStart: 2, selectionEnd: 8 }));
    expect(textarea.selectionDirection).toBe('forward');
  });

  it('does not steal focus from page chrome', () => {
    const { doc, proxy, state } = setup();
    const chrome = doc.createElement('input');
    doc.body.appendChild(chrome);
    chrome.focus();
    proxy.update(state());
    expect(doc.activeElement).toBe(chrome);
  });

  it('hands focus back to the canvas when no editable is focused', () => {
    const { doc, canvas, proxy, state, sink } = setup();
    proxy.update(state());
    proxy.update(null);
    expect(proxy.active).toBe(false);
    expect(doc.activeElement).toBe(canvas);
    // Our own blur is not a report that focus left the app.
    expect(sink.calls.filter(call => call[0] === 'blur')).toEqual([]);
  });

  it('forwards beforeinput as an edit intent and cancels it', () => {
    const { proxy, textarea, sink, state } = setup();
    proxy.update(state());
    const event = textarea.dispatch('beforeinput', { inputType: 'insertText', data: 'x' });
    expect(event.defaultPrevented).toBe(true);
    expect(sink.calls).toEqual([['beforeInput', 'insertText', 'x']]);
  });

  /**
   * A browser that corrects a word does it in one of two ways, and says
   * which word in neither: a textarea's `getTargetRanges()` is empty.
   */
  describe('replacing a word rather than the selection', () => {
    const teh = { text: 'a teh z', selectionStart: 7, selectionEnd: 7 };

    it('takes the word the browser selected first, as a spelling suggestion does in WebKitGTK', () => {
      const { proxy, textarea, sink, state } = setup();
      proxy.update(state(teh));
      textarea.setSelectionRange(2, 5);
      const event = textarea.dispatch('beforeinput', { inputType: 'insertText', data: 'the' });
      expect(event.defaultPrevented).toBe(true);
      expect(sink.calls).toEqual([['beforeInput', 'insertText', 'the', { start: 2, end: 5, text: 'teh' }]]);
      // The runtime's selection is back, so what is typed next is typed there.
      expect([textarea.selectionStart, textarea.selectionEnd]).toEqual([7, 7]);
      textarea.dispatch('beforeinput', { inputType: 'insertText', data: '!' });
      expect(sink.calls.at(-1)).toEqual(['beforeInput', 'insertText', '!']);
    });

    it('lets the browser apply a correction it has not placed yet, reads it, and puts the text back', () => {
      const { proxy, textarea, sink, state } = setup();
      proxy.update(state(teh));
      const event = textarea.dispatch('beforeinput', { inputType: 'insertReplacementText', data: 'the' });
      expect(event.defaultPrevented).toBe(false);
      expect(sink.calls).toEqual([]);
      textarea.value = 'a the z';
      textarea.setSelectionRange(5, 5);
      textarea.dispatch('input', { inputType: 'insertReplacementText' });
      expect(sink.calls).toEqual([['beforeInput', 'insertReplacementText', 'the', { start: 2, end: 5, text: 'teh' }]]);
      expect(textarea.value).toBe('a teh z');
      expect(textarea.selectionStart).toBe(7);
    });

    it('takes a selection a key moved for the selection, which the runtime hears about itself', () => {
      const { proxy, textarea, sink, state } = setup();
      proxy.update(state(teh));
      textarea.dispatch('keydown', { key: 'ArrowLeft' });
      textarea.setSelectionRange(6, 7);
      textarea.dispatch('keydown', { key: 'x' });
      textarea.dispatch('beforeinput', { inputType: 'insertText', data: 'x' });
      expect(sink.calls.filter(call => call[0] === 'beforeInput')).toEqual([['beforeInput', 'insertText', 'x']]);
    });

    it('forgets a correction the browser never applied', () => {
      const { proxy, textarea, sink, state } = setup();
      proxy.update(state(teh));
      textarea.dispatch('beforeinput', { inputType: 'insertReplacementText', data: 'the' });
      textarea.dispatch('beforeinput', { inputType: 'insertText', data: '!' });
      proxy.update(state({ text: 'a teh z!', selectionStart: 8, selectionEnd: 8 }));
      textarea.dispatch('input');
      expect(sink.calls).toEqual([['beforeInput', 'insertText', '!']]);
    });

    it.each([
      ['a teh z', 'a the z', 'the', 'the', 2, 5],
      ['a teh z', 'a the z', null, 'he', 3, 5],
      ['omw', 'on my way!', 'on my way!', 'on my way!', 0, 3],
      ['aa', 'aaa', 'aa', 'aa', 1, 2],
      ['one two', 'one ', '', '', 4, 7]
    ])('reads %j becoming %j by %j', (before, after, data, inserted, start, end) => {
      const edit = replacementBetween(before, after, data)!;
      expect(edit).toEqual({ data: inserted, replaces: { start, end, text: before.slice(start, end) } });
      expect(before.slice(0, start) + inserted + before.slice(end)).toBe(after);
    });

    it('reads nothing from text that did not change', () => {
      expect(replacementBetween('same', 'same', 'same')).toBeNull();
    });
  });

  it('cancels but does not forward the edits the keys already carry', () => {
    // Backspace reaches the runtime as a key press and is applied there;
    // forwarding the textarea's deleteContentBackward too deleted twice.
    const { proxy, textarea, sink, state } = setup();
    proxy.update(state());
    for (const inputType of [
      'deleteContentBackward',
      'deleteContentForward',
      'deleteWordBackward',
      'deleteSoftLineBackward',
      'insertLineBreak',
      'insertParagraph',
      'historyUndo',
      'historyRedo'
    ]) {
      expect(textarea.dispatch('beforeinput', { inputType }).defaultPrevented).toBe(true);
    }
    expect(textarea.dispatch('beforeinput', { inputType: 'insertFromPaste', data: 'p' }).defaultPrevented).toBe(true);
    expect(sink.calls).toEqual([]);
  });

  it('runs a composition: empties itself at the start, reports each input, commits at the end', () => {
    const { proxy, textarea, sink, state } = setup();
    proxy.update(state());
    textarea.dispatch('compositionstart');
    expect(textarea.value).toBe('');
    expect(sink.calls).toEqual([['compositionStart']]);

    // The IME writes into the empty element; those inputs are not cancellable.
    const composing = textarea.dispatch('beforeinput', { inputType: 'insertCompositionText', data: 'n' });
    expect(composing.defaultPrevented).toBe(false);
    textarea.value = 'n';
    textarea.setSelectionRange(1, 1);
    textarea.dispatch('input');
    textarea.value = 'ni';
    textarea.setSelectionRange(2, 2);
    textarea.dispatch('input');
    expect(sink.calls.slice(1)).toEqual([
      ['compositionUpdate', 'n', 1],
      ['compositionUpdate', 'ni', 2]
    ]);

    // A state arriving mid-composition must not overwrite the IME's text.
    proxy.update(state({ text: 'hello nworld' }));
    expect(textarea.value).toBe('ni');

    textarea.dispatch('compositionend', { data: '你' });
    expect(sink.calls.at(-1)).toEqual(['compositionEnd', '你']);
    // Mirrored again from the last known state.
    expect(textarea.value).toBe('hello nworld');
    // Later inputs are ordinary again.
    textarea.dispatch('input');
    expect(sink.calls.at(-1)).toEqual(['compositionEnd', '你']);
  });

  it('pastes from the clipboard event and copies or cuts the runtime selection', () => {
    const { proxy, textarea, sink, state } = setup();
    proxy.update(state({ selectionStart: 0, selectionEnd: 5 }));
    const written: string[] = [];
    const clipboardData = {
      getData: (type: string) => (type === 'text/plain' ? 'pasted' : ''),
      setData: (_type: string, value: string) => void written.push(value)
    };
    expect(textarea.dispatch('paste', { clipboardData }).defaultPrevented).toBe(true);
    expect(sink.calls.at(-1)).toEqual(['paste', 'pasted', null]);
    textarea.dispatch('copy', { clipboardData });
    expect(written).toEqual(['hello']);
    textarea.dispatch('cut', { clipboardData });
    expect(written).toEqual(['hello', 'hello']);
    expect(sink.calls.at(-1)).toEqual(['beforeInput', 'deleteByCut', null]);
  });

  it('copies and cuts what a surface says, with or without a selection', () => {
    // A code editor copies its whole line when nothing is selected, and
    // several selections joined; Chrome fires copy and cut either way.
    const { proxy, textarea, sink, state } = setup();
    const written: string[] = [];
    const clipboardData = { getData: () => '', setData: (_type: string, value: string) => void written.push(value) };
    proxy.update(state({ selectionStart: 2, selectionEnd: 2, clipboard: 'hello world\n' }));
    textarea.dispatch('copy', { clipboardData });
    textarea.dispatch('cut', { clipboardData });
    expect(written).toEqual(['hello world\n', 'hello world\n']);
    expect(sink.calls.at(-1)).toEqual(['beforeInput', 'deleteByCut', null]);
    const calls = sink.calls.length;
    proxy.update(state({ selectionStart: 0, selectionEnd: 5, clipboard: '' }));
    textarea.dispatch('cut', { clipboardData });
    // Nothing to take, so nothing to delete.
    expect(sink.calls.length).toBe(calls);
  });

  it("copies the selection's HTML beside its text when the state has some", () => {
    const { proxy, textarea, state } = setup();
    const written: [string, string][] = [];
    const clipboardData = {
      getData: () => '',
      setData: (type: string, value: string) => void written.push([type, value])
    };
    proxy.update(state({ selectionStart: 0, selectionEnd: 5, html: '<b>hello</b>' }));
    textarea.dispatch('copy', { clipboardData });
    expect(written).toEqual([
      ['text/plain', 'hello'],
      ['text/html', '<b>hello</b>']
    ]);
    written.length = 0;
    proxy.update(state({ selectionStart: 0, selectionEnd: 5 }));
    textarea.dispatch('copy', { clipboardData });
    expect(written).toEqual([['text/plain', 'hello']]);
  });

  /**
   * A paste with nothing editable focused.
   *
   * The proxy blurs and hands focus back to the canvas when no field
   * has it, so the browser fires `paste` there — and the listener on
   * the textarea never hears it. Before this the text was dropped
   * before it reached the application at all, which is one half of why
   * a grid could not be pasted into; the other half was the editing
   * controller having nowhere to send it.
   */
  it('takes a paste aimed at the canvas when no field has focus', () => {
    const { proxy, canvas, sink } = setup();
    proxy.update(null);
    const clipboardData = {
      getData: (type: string) => (type === 'text/plain' ? 'a\tb\nc\td' : ''),
      setData: () => undefined
    };

    expect(canvas.dispatch('paste', { clipboardData }).defaultPrevented).toBe(true);

    expect(sink.calls.at(-1)).toEqual(['paste', 'a\tb\nc\td', null]);
  });

  /**
   * The browser's copy over a canvas, from the Edit menu or the page's
   * own Cmd+C, had nothing to take: a canvas has no selection of its
   * own. The runtime says what static text is selected, and the proxy
   * answers the event with it in the same task. A browser aims a copy
   * at the selection's node, so with none it reaches the document.
   */
  describe('a copy aimed at the canvas', () => {
    const board = () => {
      const written: [string, string][] = [];
      const clipboardData = {
        getData: () => '',
        setData: (type: string, value: string) => void written.push([type, value])
      };
      return { written, clipboardData };
    };

    it('copies the static text the runtime selected', () => {
      const { proxy, doc } = setup();
      proxy.update(null);
      proxy.setSelectedText('Chip on the rim\nCamila Duarte');
      const { written, clipboardData } = board();

      expect(doc.dispatch('copy', { clipboardData }).defaultPrevented).toBe(true);

      expect(written).toEqual([['text/plain', 'Chip on the rim\nCamila Duarte']]);
    });

    it('leaves the event alone when nothing is selected, and again once it is cleared', () => {
      const { proxy, doc } = setup();
      proxy.update(null);
      const { written, clipboardData } = board();
      expect(doc.dispatch('copy', { clipboardData }).defaultPrevented).toBe(false);

      proxy.setSelectedText('word');
      proxy.setSelectedText('');
      expect(doc.dispatch('copy', { clipboardData }).defaultPrevented).toBe(false);
      expect(written).toEqual([]);
    });

    it('leaves a copy alone while something else on the page has focus', () => {
      const { proxy, doc } = setup();
      proxy.update(null);
      proxy.setSelectedText('word');
      doc.activeElement = doc.body;
      const { written, clipboardData } = board();

      expect(doc.dispatch('copy', { clipboardData }).defaultPrevented).toBe(false);
      expect(written).toEqual([]);
    });

    it('leaves a copy to the field while the field has focus', () => {
      const { proxy, doc, textarea, state } = setup();
      proxy.update(state());
      proxy.setSelectedText('stale');
      expect(doc.activeElement).toBe(textarea);
      const { written, clipboardData } = board();

      expect(doc.dispatch('copy', { clipboardData }).defaultPrevented).toBe(false);

      expect(written).toEqual([]);
    });
  });

  it('carries the HTML a paste had along with its text', () => {
    // A copy from a web page or a document has its headings, lists and
    // links in the HTML; an editor that keeps structure needs them, and
    // the proxy used to read the plain text only.
    const { proxy, textarea, sink, state } = setup();
    proxy.update(state());
    const html = '<h2>Steps</h2><ul><li>one</li></ul>';
    const clipboardData = {
      getData: (type: string) => (type === 'text/html' ? html : 'Steps\none'),
      setData: () => undefined
    };
    textarea.dispatch('paste', { clipboardData });
    expect(sink.calls.at(-1)).toEqual(['paste', 'Steps\none', html]);
  });

  /** One paste, one delivery: the event goes to whichever has focus. */
  it('does not take it twice when the field does have focus', () => {
    const { proxy, canvas, textarea, sink, state } = setup();
    proxy.update(state());
    expect(textarea.ownerDocument.activeElement).toBe(textarea);
    const clipboardData = { getData: () => 'x', setData: () => undefined };

    canvas.dispatch('paste', { clipboardData });

    expect(sink.calls.filter(call => call[0] === 'paste')).toEqual([]);
  });

  it('forwards key events from the textarea', () => {
    const { proxy, textarea, sink, state } = setup();
    proxy.update(state());
    textarea.dispatch('keydown', { key: 'ArrowLeft' });
    textarea.dispatch('keyup', { key: 'ArrowLeft' });
    expect(sink.calls.map(call => call[0])).toEqual(['keyDown', 'keyUp']);
  });

  it('reports focus leaving for something other than the canvas, but not the window blurring', () => {
    const { doc, canvas, proxy, textarea, sink, state } = setup();
    proxy.update(state());
    textarea.dispatch('blur', { relatedTarget: canvas });
    expect(sink.calls).toEqual([]);
    doc.focused = false;
    textarea.dispatch('blur', { relatedTarget: null });
    expect(sink.calls).toEqual([]);
    doc.focused = true;
    textarea.dispatch('blur', { relatedTarget: doc.createElement('input') });
    expect(sink.calls).toEqual([['blur']]);
  });

  it("carries the focused editable's semantics for the accessibility mirror", () => {
    const { proxy, textarea, state } = setup();
    // What a browser test tells it from a field of the page's own by.
    expect(textarea.attributes.has('data-gesso-editing')).toBe(true);
    proxy.update(state());
    // Hidden from assistive technology by default: an unlabelled text
    // box floating over an application is noise.
    expect(textarea.attributes.get('aria-hidden')).toBe('true');

    proxy.describe({
      id: 'n1',
      parent: null,
      index: 0,
      role: 'textbox',
      label: 'Email',
      states: ['required']
    });

    expect(textarea.attributes.has('aria-hidden')).toBe(false);
    expect(textarea.attributes.get('role')).toBe('textbox');
    expect(textarea.attributes.get('aria-label')).toBe('Email');
    expect(textarea.attributes.get('aria-required')).toBe('true');

    proxy.describe(null);
    expect(textarea.attributes.get('aria-hidden')).toBe('true');
    expect(textarea.attributes.has('aria-label')).toBe(false);
  });

  it('says which list a combobox field opens, that it suggests, and which option is lit', () => {
    const { proxy, textarea, state } = setup();
    proxy.update(state());
    const field = {
      id: 'n1',
      parent: null,
      index: 0,
      role: 'combobox',
      label: 'Assignee',
      states: ['expanded'],
      autocomplete: 'list'
    } as const;

    proxy.describe(field, 'gesso-n3', 'gesso-n2');
    expect(textarea.attributes.get('aria-controls')).toBe('gesso-n2');
    expect(textarea.attributes.get('aria-activedescendant')).toBe('gesso-n3');
    expect(textarea.attributes.get('aria-autocomplete')).toBe('list');

    // Closed: no list to name, and still a field that suggests.
    proxy.describe({ ...field, states: ['collapsed'] });
    expect(textarea.attributes.has('aria-controls')).toBe(false);
    expect(textarea.attributes.get('aria-autocomplete')).toBe('list');

    proxy.describe(null);
    expect(textarea.attributes.has('aria-autocomplete')).toBe(false);
  });

  it('takes focus back from whatever the mirror had focused', () => {
    const { doc, proxy, textarea, state } = setup();
    const mirrored = doc.createElement('div');
    doc.body.appendChild(mirrored);
    mirrored.focus();
    proxy.update(state());
    // `update` leaves focus alone when it is somewhere it does not
    // recognise; the mirror is the one that knows this element is the
    // app's own, and says so by calling focus().
    expect(doc.activeElement).toBe(mirrored);

    proxy.focus();

    expect(doc.activeElement).toBe(textarea);
  });

  it('tells the phone keyboard what its Return key is for', () => {
    const { proxy, textarea, state } = setup();

    proxy.update(state());
    expect(textarea.attributes.get('enterkeyhint')).toBe('done');

    proxy.update(state({ multiline: true }));
    expect(textarea.attributes.get('enterkeyhint')).toBe('enter');
  });

  it('asks the phone for the keyboard the field wants, and spellchecks only a field that asked', () => {
    const { proxy, textarea, state } = setup();

    proxy.update(state());
    expect(textarea.attributes.has('inputmode')).toBe(false);
    expect(textarea.attributes.get('spellcheck')).toBe('false');

    proxy.update(state({ inputMode: 'email', spellCheck: true }));
    expect(textarea.attributes.get('inputmode')).toBe('email');
    expect(textarea.attributes.get('spellcheck')).toBe('true');
    expect(textarea.attributes.get('autocorrect')).toBe('on');

    // The next field to take focus asks for neither.
    proxy.update(state());
    expect(textarea.attributes.has('inputmode')).toBe(false);
    expect(textarea.attributes.get('spellcheck')).toBe('false');
    expect(textarea.attributes.get('autocorrect')).toBe('off');
  });

  it('tells the platform the field’s language and direction, and forgets the language for a field without one', () => {
    const { proxy, textarea, state } = setup();

    proxy.update(state({ lang: 'de-CH', dir: 'ltr' }));
    expect(textarea.attributes.get('lang')).toBe('de-CH');
    expect(textarea.attributes.get('dir')).toBe('ltr');

    proxy.update(state({ lang: 'ar', dir: 'rtl' }));
    expect(textarea.attributes.get('lang')).toBe('ar');
    expect(textarea.attributes.get('dir')).toBe('rtl');

    // The page's language, and left to right, where the field says neither.
    proxy.update(state());
    expect(textarea.attributes.has('lang')).toBe(false);
    expect(textarea.attributes.get('dir')).toBe('ltr');
  });

  describe('raiseKeyboard', () => {
    it('retakes focus it already holds, without reporting a blur', () => {
      const { doc, proxy, textarea, state, sink } = setup();
      proxy.update(state());
      expect(doc.activeElement).toBe(textarea);
      sink.calls.length = 0;

      proxy.raiseKeyboard();

      // A phone raises its keyboard for a focus a gesture caused, and
      // an element that is already focused cannot be focused again —
      // so the focus has to be dropped first.
      expect(doc.activeElement).toBe(textarea);
      expect(sink.calls.map(call => call[0])).not.toContain('blur');
    });

    it('takes focus when something else has it', () => {
      const { doc, proxy, textarea, canvas, state } = setup();
      proxy.update(state());
      canvas.focus();
      expect(doc.activeElement).toBe(canvas);

      proxy.raiseKeyboard();

      expect(doc.activeElement).toBe(textarea);
    });

    it('does nothing when no editable has focus', () => {
      const { doc, proxy, canvas } = setup();

      proxy.raiseKeyboard();

      expect(doc.activeElement).toBe(canvas);
    });
  });

  /**
   * A secret field is edited through a password input, the one element
   * the browser and the OS treat as a password: secure input on macOS,
   * no autocorrect, a "secure text field" to a screen reader.
   */
  describe('a secret field', () => {
    const secret = { text: '••••••••', selectionStart: 8, selectionEnd: 8, clipboard: '', secret: true } as const;

    it('is edited through a password input that holds only the mask', () => {
      const { doc, proxy, textarea, state } = setup();
      proxy.update(state(secret));
      const input = proxy.element as unknown as FakeElement;
      expect(input).not.toBe(textarea);
      expect(input.tag).toBe('input');
      expect(input.attributes.get('type')).toBe('password');
      expect(input.attributes.get('autocomplete')).toBe('off');
      expect(input.attributes.get('spellcheck')).toBe('false');
      expect(input.parent).toBe(doc.body);
      expect(input.tabIndex).toBe(-1);
      expect(input.style.opacity).toBe('0');
      expect(doc.activeElement).toBe(input);
      expect(input.value).toBe('••••••••');
      expect(input.selectionStart).toBe(8);
      expect(input.style.left).toBe('140px');
    });

    it('hears everything the textarea hears', () => {
      const { proxy, sink, state } = setup();
      proxy.update(state(secret));
      const input = proxy.element as unknown as FakeElement;
      expect(input.dispatch('beforeinput', { inputType: 'insertText', data: 'x' }).defaultPrevented).toBe(true);
      input.dispatch('keydown', { key: 'a' });
      input.dispatch('keyup', { key: 'a' });
      input.dispatch('compositionstart');
      input.value = 'n';
      input.selectionStart = 1;
      input.dispatch('input');
      input.dispatch('compositionend', { data: 'n' } as Partial<FakeEvent>);
      const clipboardData = { getData: (type: string) => (type === 'text/plain' ? 'pasted' : ''), setData: () => {} };
      input.dispatch('paste', { clipboardData });
      expect(sink.calls).toEqual([
        ['beforeInput', 'insertText', 'x'],
        ['keyDown', expect.anything()],
        ['keyUp', expect.anything()],
        ['compositionStart'],
        ['compositionUpdate', 'n', 1],
        ['compositionEnd', 'n'],
        ['paste', 'pasted', null]
      ]);
    });

    it('gives a copy or a cut nothing and deletes nothing', () => {
      const { proxy, sink, state } = setup();
      proxy.update(state({ ...secret, selectionStart: 0 }));
      const input = proxy.element as unknown as FakeElement;
      const written: string[] = [];
      const clipboardData = { getData: () => '', setData: (_type: string, value: string) => void written.push(value) };
      expect(input.dispatch('copy', { clipboardData }).defaultPrevented).toBe(true);
      expect(input.dispatch('cut', { clipboardData }).defaultPrevented).toBe(true);
      expect(written).toEqual([]);
      expect(sink.calls).toEqual([]);
    });

    it('moves focus and the semantics between the two elements without reporting a blur', () => {
      const { doc, proxy, textarea, sink, state } = setup();
      proxy.update(state());
      proxy.describe({ id: 'n1', parent: null, index: 0, role: 'textbox', label: 'Name' });

      proxy.update(state(secret));
      proxy.describe({ id: 'n2', parent: null, index: 0, role: 'textbox', label: 'Password', valueText: '••••••••' });
      const input = proxy.element as unknown as FakeElement;
      expect(doc.activeElement).toBe(input);
      expect(input.attributes.get('aria-label')).toBe('Password');
      expect(input.attributes.has('aria-hidden')).toBe(false);
      expect(textarea.attributes.get('aria-hidden')).toBe('true');
      expect(textarea.attributes.has('aria-label')).toBe(false);
      // The record's value is not copied onto the element: its own
      // value is what a screen reader reads, and here that is the mask.
      expect([...input.attributes.values()].some(value => value.includes('•'))).toBe(false);

      proxy.update(state());
      expect(proxy.element).toBe(textarea as unknown);
      expect(doc.activeElement).toBe(textarea);
      expect(textarea.attributes.get('aria-label')).toBe('Password');
      expect(input.value).toBe('');
      expect(sink.calls.filter(call => call[0] === 'blur')).toEqual([]);
    });

    it('is emptied when editing ends, and removed on dispose', () => {
      const { doc, canvas, proxy, state } = setup();
      proxy.update(state(secret));
      const input = proxy.element as unknown as FakeElement;
      proxy.update(null);
      expect(input.value).toBe('');
      expect(doc.activeElement).toBe(canvas);
      proxy.dispose();
      expect(input.parent).toBeNull();
    });
  });

  it('removes the element and listeners on dispose', () => {
    const { doc, proxy, textarea, state } = setup();
    proxy.update(state());
    proxy.dispose();
    expect(textarea.parent).toBeNull();
    expect(doc.defaultView.removeEventListener).toHaveBeenCalled();
    expect(() => proxy.update(state())).not.toThrow();
  });
});
