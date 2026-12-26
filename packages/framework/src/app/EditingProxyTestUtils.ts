import { vi } from 'vitest';

import type { EditingState } from 'gesso-core';
import { EditingProxy, type EditingProxySink } from './EditingProxy';

/**
 * It imports vitest, so nothing outside a spec may import it.
 *
 * Just enough DOM for the proxy: elements with listeners, focus that
 * moves `activeElement` and fires blur/focus, a textarea's value and
 * selection, and a document with a body and a window. Vitest runs in
 * Node, and the proxy's contract with the DOM is exactly what these
 * specs pin.
 */
export class FakeElement {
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

export class FakeEvent {
  defaultPrevented = false;
  inputType = '';
  data: string | null = null;
  relatedTarget: FakeElement | null = null;
  clipboardData: { getData(type: string): string; setData(type: string, value: string): void } | null = null;
  key = '';
  keyCode = 0;
  isComposing = false;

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

export class FakeDocument {
  readonly body: FakeElement;
  activeElement: FakeElement | null;
  /** Whether the pointer is a finger, as on a phone. */
  coarse = false;
  readonly defaultView = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    matchMedia: (query: string) => ({ matches: query === '(pointer: coarse)' && this.coarse })
  };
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

export function createSink(): EditingProxySink & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) =>
      void calls.push([name, ...args]);
  return {
    calls,
    beforeInput: record('beforeInput'),
    select: record('select'),
    compositionStart: record('compositionStart'),
    compositionUpdate: record('compositionUpdate'),
    compositionEnd: record('compositionEnd'),
    paste: record('paste'),
    blur: record('blur'),
    keyDown: record('keyDown'),
    keyUp: record('keyUp')
  };
}

export function setup() {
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
