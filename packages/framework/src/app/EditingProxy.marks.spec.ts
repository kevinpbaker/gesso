import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditingLook, EditingState } from 'gesso-core';

import { EditingProxy, type EditingProxySink } from './EditingProxy';

/** What the proxy asked of `SpellingMarks`, which has a spec of its own. */
const asked: unknown[][] = [];
vi.mock('./SpellingMarks', () => ({
  SpellingMarks: class {
    writing = false;
    constructor(_textarea: unknown, _canvas: unknown, faces: unknown[]) {
      asked.push(['made', faces.length]);
    }
    lay(state: EditingState, composing: boolean): boolean {
      asked.push(['lay', state.text, composing]);
      return !composing;
    }
    write(text: string): boolean {
      asked.push(['write', text]);
      // As an editing command would, the element saying what is done to it.
      this.writing = true;
      element.dispatch('beforeinput', { inputType: 'insertText', data: text });
      element.value = text;
      element.dispatch('input');
      this.writing = false;
      return true;
    }
    settle(whole: boolean): void {
      asked.push(['settle', whole]);
    }
    check(): void {}
    clear(): void {
      asked.push(['clear']);
    }
  }
}));

type Listener = (event: object) => void;

/** An element that keeps what it is given and calls its listeners. */
function fakeElement(doc: object) {
  const listeners = new Map<string, Listener[]>();
  const attributes = new Map<string, string>();
  return {
    ownerDocument: doc,
    style: {} as Record<string, string>,
    value: '',
    selectionStart: 0,
    selectionEnd: 0,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    getAttribute: (name: string) => attributes.get(name) ?? null,
    removeAttribute: (name: string) => void attributes.delete(name),
    addEventListener: (type: string, listener: Listener) =>
      void listeners.set(type, [...(listeners.get(type) ?? []), listener]),
    removeEventListener: () => {},
    dispatch(type: string, init: object = {}) {
      listeners.get(type)?.forEach(listener => listener({ preventDefault: () => {}, ...init }));
    },
    setSelectionRange(start: number, end: number) {
      this.selectionStart = start;
      this.selectionEnd = end;
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    focus: () => {},
    remove: () => {}
  };
}
let element: ReturnType<typeof fakeElement>;

function setup(coarse = false) {
  const heard: string[] = [];
  const doc = {
    body: { appendChild: () => {} },
    activeElement: null,
    defaultView: { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: coarse }) },
    createElement: () => element,
    addEventListener() {},
    removeEventListener() {}
  };
  element = fakeElement(doc);
  const sink = new Proxy({}, { get: (_, name: string) => () => heard.push(name) }) as EditingProxySink;
  const proxy = new EditingProxy(fakeElement(doc) as never, sink);
  return { proxy, heard };
}

const face = { family: 'gesso Inter', source: 'https://app.test/inter.woff2', descriptors: {} };
const state = (text: string, look?: Partial<EditingLook>): EditingState => ({
  text,
  selectionStart: text.length,
  selectionEnd: text.length,
  caret: { x: 40, y: 20, width: 1, height: 17 },
  multiline: true,
  composing: false,
  ...(look === undefined ? {} : { spellCheck: true, look: { field: 'note', ...look } as EditingLook })
});

/** Until the module the proxy asked for is here. */
const loaded = () => vi.waitFor(() => expect(asked[0]?.[0]).toBe('made'));

describe('EditingProxy, over a spellchecked field', () => {
  beforeEach(() => void asked.splice(0));

  it('asks for the marks with the first such field, with every face it was given meanwhile', async () => {
    const { proxy } = setup();
    proxy.update(state('a name'));
    proxy.update(state('helo', { faces: [face] }));
    proxy.update(state('helo w', { faces: [face] }));
    await loaded();
    expect(asked).toEqual([
      ['made', 2],
      ['lay', 'helo w', false],
      ['settle', false]
    ]);
    // Laid over the field, the element is not moved to the caret again.
    const { left } = element.style;
    element.style.left = 'where the marks put it';
    proxy.update({ ...state('helo wr', {}), caret: { x: 90, y: 20, width: 1, height: 17 } });
    expect(element.style.left).toBe('where the marks put it');
    expect(left).toBe('40px');
    proxy.update(null);
    expect(asked.at(-1)).toEqual(['clear']);
  });

  it('does not take the text it writes for the person’s', async () => {
    const { proxy, heard } = setup();
    proxy.update(state('helo', {}));
    await loaded();
    proxy.update(state('helo w', {}));
    expect(asked).toContainEqual(['write', 'helo w']);
    expect(asked.at(-1)).toEqual(['settle', false]);
    expect(heard).toEqual([]);
    element.dispatch('beforeinput', { inputType: 'insertText', data: 'r' });
    expect(heard).toEqual(['beforeInput']);
  });

  it('goes back to the caret when an IME opens', async () => {
    const { proxy } = setup();
    proxy.update(state('helo', {}));
    await loaded();
    element.style.left = '';
    element.dispatch('compositionstart');
    expect(asked.at(-1)).toEqual(['lay', 'helo', true]);
    expect(element.style.left).toBe('40px');
  });

  it('leaves marking to the keyboard where a finger points', async () => {
    const { proxy } = setup(true);
    proxy.update(state('helo', {}));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(asked).toEqual([]);
  });
});
