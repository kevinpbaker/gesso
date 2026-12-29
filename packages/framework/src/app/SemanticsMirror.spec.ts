import { describe, expect, it, vi } from 'vitest';

import type { UiSemanticsRecord, UiSemanticsUpdate } from 'gesso-core';
import { SemanticsMirror, type EditingMirrorTarget, type SemanticsMirrorSink } from './SemanticsMirror';

/**
 * Just enough DOM for the mirror: a tree with ordered children,
 * attributes, text, focus that moves `activeElement`, and events that
 * bubble to the container the mirror listens on. Vitest runs in Node,
 * and what this class owes the DOM is exactly what these specs pin —
 * the same approach `EditingProxy.spec` takes.
 */
class FakeElement {
  id = '';
  /**
   * Every style property this element has ever been assigned, in order,
   * as `name:value`.
   *
   * A style write is the cost these specs are about, and it is a cost
   * whether or not the value changed: assigning the same string still
   * invalidates the element's style. So counting assignments is the
   * only measurement that can tell the fix from the bug — reading
   * `style.left` afterwards looks identical either way. Hence the proxy
   * rather than a plain object: `Object.assign`, which is how the
   * mirror sets up an element, goes through the set trap too.
   */
  readonly styleWrites: string[] = [];

  readonly style: Record<string, string> = new Proxy({} as Record<string, string>, {
    set: (target, property, value: string) => {
      this.styleWrites.push(`${String(property)}:${value}`);
      target[property as string] = value;
      return true;
    }
  });

  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, Set<(event: FakeEvent) => void>>();
  readonly children: FakeElement[] = [];
  parent: FakeElement | null = null;
  tabIndex = 0;
  /** Scrolled as a browser does it: held to what there is, and a `scroll` event that does not bubble. */
  private readonly offset = { x: 0, y: 0 };

  get scrollLeft(): number {
    return this.offset.x;
  }

  set scrollLeft(value: number) {
    this.scrollTo(value, this.offset.y);
  }

  get scrollTop(): number {
    return this.offset.y;
  }

  set scrollTop(value: number) {
    this.scrollTo(this.offset.x, value);
  }

  scrollTo(x: number, y: number): void {
    const range = (side: 'width' | 'height'): number =>
      this.style.overflow === 'auto'
        ? Math.max(0, parseFloat(this.children.at(-1)!.style[side]!) - parseFloat(this.style[side]!))
        : 0;
    this.offset.x = Math.min(Math.max(0, x), range('width'));
    this.offset.y = Math.min(Math.max(0, y), range('height'));
    this.dispatch('scroll');
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  rect = { left: 24, top: 16, width: 800, height: 600 };

  /**
   * Text, with the DOM's own destructive semantics.
   *
   * Assigning `textContent` replaces *every* child node, elements
   * included. Modelling it as a plain field, which this did at first,
   * makes the fake disagree with the browser in the one way that
   * matters for a container: the mirror writes `textContent` while
   * describing a node, and in a real document that empties it. A
   * labelled `tablist` full of tabs came back from Chrome as a leaf
   * while these specs said it was fine.
   */
  private text = '';

  get textContent(): string {
    return this.text;
  }

  /**
   * The first child node: the text, when there is some, as a text node
   * written before any child element is first in a real document.
   */
  get firstChild(): { nodeType: number; nodeValue: string } | FakeElement | null {
    if (this.text !== '') {
      const read = (): string => this.text;
      const write = (value: string): void => {
        this.text = value;
      };
      return {
        nodeType: 3,
        get nodeValue() {
          return read();
        },
        set nodeValue(value: string) {
          write(value);
        }
      };
    }
    return this.children[0] ?? null;
  }

  set textContent(value: string) {
    this.text = value;
    for (const child of this.children.splice(0)) {
      child.parent = null;
    }
  }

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

  getAttributeNames(): string[] {
    return [...this.attributes.keys()];
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  appendChild(child: FakeElement): void {
    child.remove();
    child.parent = this;
    this.children.push(child);
  }

  insertBefore(child: FakeElement | FakeText, before: FakeElement | FakeText | null): void {
    if (child instanceof FakeText) {
      // Only ever in front of everything, and only where no text was.
      this.text = child.nodeValue;
      return;
    }
    child.remove();
    child.parent = this;
    const index = before === null || before instanceof FakeText ? -1 : this.children.indexOf(before);
    if (index < 0) {
      this.children.push(child);
    } else {
      this.children.splice(index, 0, child);
    }
  }

  remove(): void {
    const index = this.parent?.children.indexOf(this) ?? -1;
    if (this.parent !== null && index >= 0) {
      this.parent.children.splice(index, 1);
    }
    this.parent = null;
  }

  contains(other: FakeElement | null): boolean {
    for (let node = other; node !== null; node = node.parent) {
      if (node === this) {
        return true;
      }
    }
    return false;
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

  /** Dispatches an event that bubbles, as a DOM event does. */
  dispatch(type: string, init: Partial<FakeEvent> = {}): FakeEvent {
    const event = new FakeEvent(type, { target: this, ...init });
    const path: FakeElement[] = [this];
    while (path[path.length - 1].parent !== null) {
      path.push(path[path.length - 1].parent!);
    }
    for (const node of path) {
      for (const listener of node.listeners.get(type) ?? []) {
        listener(event);
      }
    }
    return event;
  }

  /** The DOM's own way in, for the events the mirror sends its elements. */
  dispatchEvent(event: Event): boolean {
    const detail = (event as CustomEvent<unknown>).detail;
    return !this.dispatch(event.type, { detail } as Partial<FakeEvent>).defaultPrevented;
  }

  getBoundingClientRect() {
    return this.rect;
  }

  focus(): void {
    const previous = this.ownerDocument.activeElement;
    if (previous === this) {
      return;
    }
    this.ownerDocument.activeElement = this;
    this.dispatch('focusin', { relatedTarget: previous });
  }
}

class FakeEvent {
  target: FakeElement | null = null;
  relatedTarget: FakeElement | null = null;
  key = '';
  shiftKey = false;
  ctrlKey = false;
  altKey = false;
  metaKey = false;
  timeStamp = 0;
  defaultPrevented = false;
  clipboardData: { getData(type: string): string; setData(type: string, value: string): void } | null = null;

  constructor(
    readonly type: string,
    init: Partial<FakeEvent>
  ) {
    Object.assign(this, init);
  }

  preventDefault(): void {
    this.defaultPrevented = true;
  }

  stopPropagation(): void {}
}

/** A text node, which the mirror makes only to put in front of an element's children. */
class FakeText {
  readonly nodeType = 3;
  constructor(readonly nodeValue: string) {}
}

class FakeDocument {
  readonly body: FakeElement;
  readonly head: FakeElement;
  activeElement: FakeElement | null;
  readonly defaultView = { addEventListener: vi.fn(), removeEventListener: vi.fn() };

  constructor() {
    this.body = new FakeElement(this, 'body');
    this.head = new FakeElement(this, 'head');
    this.activeElement = this.body;
  }

  createElement(tag: string): FakeElement {
    return new FakeElement(this, tag);
  }

  getElementById(id: string): FakeElement | null {
    return this.head.children.find(element => element.id === id) ?? null;
  }

  createTextNode(value: string): FakeText {
    return new FakeText(value);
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

function record(id: string, overrides: Partial<UiSemanticsRecord> = {}): UiSemanticsRecord {
  return { id, parent: null, index: 0, ...overrides };
}

function update(overrides: Partial<UiSemanticsUpdate> = {}): UiSemanticsUpdate {
  return { patches: [], boxes: [], ...overrides };
}

/** What a reader's scrolls and steps need, which the mirror loads when it first has to: once here, it answers at once. */
const reader = await import('./MirrorScroller');

function setup(
  editing: (EditingMirrorTarget & { described: UiSemanticsRecord | null }) | null = null,
  selectedText?: () => string
) {
  const doc = new FakeDocument();
  const canvas = doc.createElement('canvas');
  doc.body.appendChild(canvas);
  canvas.focus();
  const actions: unknown[] = [];
  const keys: string[] = [];
  const sink: SemanticsMirrorSink = {
    action: action => void actions.push(action),
    keyDown: event => void keys.push(`down:${event.key}`),
    keyUp: event => void keys.push(`up:${event.key}`),
    ...(selectedText === undefined ? {} : { selectedText })
  };
  const mirror = new SemanticsMirror(
    canvas as unknown as HTMLCanvasElement,
    sink,
    editing as EditingMirrorTarget | null
  );
  (mirror as unknown as { reader: typeof reader }).reader = reader;
  const container = mirror.element as unknown as FakeElement;
  const elementFor = (id: string): FakeElement => mirror.elementFor(id) as unknown as FakeElement;
  const apply = (next: Partial<UiSemanticsUpdate>): void => mirror.apply(update(next));
  return { doc, canvas, mirror, container, actions, keys, elementFor, apply };
}

function fakeEditing(active: boolean): EditingMirrorTarget & {
  described: UiSemanticsRecord | null;
  activeDescendant?: string;
  controls?: string;
  focused: number;
} {
  return {
    active,
    described: null,
    focused: 0,
    describe(next, activeDescendant, controls) {
      this.described = next;
      this.activeDescendant = activeDescendant;
      this.controls = controls;
    },
    focus() {
      this.focused++;
    }
  };
}

describe('SemanticsMirror', () => {
  it('clips rather than hides overflow, so the browser cannot scroll an element off its box', () => {
    // A browser scrolls even an `overflow: hidden` box to reveal what
    // it focuses, and a sidebar region left scrolled 49 pixels had
    // every element in it described above where it is drawn.
    const { container, elementFor, apply } = setup();
    apply({ patches: [{ op: 'add', node: record('nav', { role: 'navigation', label: 'Sidebar' }) }] });
    expect(container.style.overflow).toBe('clip');
    expect(elementFor('nav').style.overflow).toBe('clip');
  });

  it('is not text a select-all takes, except a text field, whose value a person may select', () => {
    // ⌘A outside a field selected every mirrored element, and the
    // browser drew its blue selection boxes over the whole app.
    const { container, elementFor, apply } = setup();
    apply({
      patches: [
        { op: 'add', node: record('p', { role: 'paragraph', label: 'Some prose' }) },
        { op: 'add', node: record('name', { role: 'textbox', label: 'Name', valueText: 'Ada' }) }
      ]
    });
    expect([container.style.userSelect, container.style.webkitUserSelect]).toEqual(['none', 'none']);
    expect(elementFor('p').style.userSelect ?? '').toBe('');
    expect([elementFor('name').style.userSelect, elementFor('name').style.webkitUserSelect]).toEqual(['text', 'text']);
    // A field that becomes prose is not selectable again.
    apply({ patches: [{ op: 'update', node: record('name', { role: 'paragraph', label: 'Ada' }) }] });
    expect(elementFor('name').style.userSelect).toBe('');
  });

  it('mirrors a record as an element carrying its ARIA', () => {
    const { container, elementFor, apply } = setup();

    const button = record('n1', { role: 'button', label: 'Save', description: 'Writes the file' });
    apply({ patches: [{ op: 'add', node: button }] });

    expect(container.children).toHaveLength(1);
    const element = elementFor('n1');
    expect(element.getAttribute('role')).toBe('button');
    expect(element.getAttribute('aria-label')).toBe('Save');
    expect(element.getAttribute('aria-description')).toBe('Writes the file');
    // Not in the browser's tab order: the app owns its focus order.
    expect(element.tabIndex).toBe(-1);
  });

  it('writes prose as text rather than as a label', () => {
    const { elementFor, apply } = setup();
    apply({ patches: [{ op: 'add', node: record('n1', { label: 'All notes saved' }) }] });

    const element = elementFor('n1');
    expect(element.textContent).toBe('All notes saved');
    expect(element.getAttribute('aria-label')).toBeNull();
    expect(element.getAttribute('role')).toBeNull();
  });

  it('writes a status as live text, so a screen reader announces the change', () => {
    const { elementFor, apply } = setup();
    apply({
      patches: [{ op: 'add', node: record('n1', { role: 'status', label: 'Passcode, 0 of 6 digits entered' }) }]
    });

    const element = elementFor('n1');
    expect(element.getAttribute('role')).toBe('status');
    // Named by the label, as every control is, and carrying the same
    // words as content: a live region announces what its content
    // becomes, and an aria-label changing on its own would be silent.
    expect(element.getAttribute('aria-label')).toBe('Passcode, 0 of 6 digits entered');
    expect(element.textContent).toBe('Passcode, 0 of 6 digits entered');

    apply({ patches: [{ op: 'add', node: record('n2', { role: 'group', label: 'Feed', live: 'polite' }) }] });
    expect(elementFor('n2').getAttribute('aria-live')).toBe('polite');
  });

  it('turns states, values and set position into ARIA attributes', () => {
    const { elementFor, apply } = setup();
    apply({
      patches: [
        {
          op: 'add',
          node: record('n1', {
            role: 'checkbox',
            label: 'Wrap lines',
            states: ['checked', 'required'],
            disabled: true,
            posInSet: 2,
            setSize: 5
          })
        }
      ]
    });

    const element = elementFor('n1');
    expect(element.getAttribute('aria-checked')).toBe('true');
    expect(element.getAttribute('aria-required')).toBe('true');
    expect(element.getAttribute('aria-disabled')).toBe('true');
    expect(element.getAttribute('aria-posinset')).toBe('2');
    expect(element.getAttribute('aria-setsize')).toBe('5');
  });

  it("writes a grid's size and a row's and cell's place in it as ARIA, and stops writing them", () => {
    const { elementFor, apply } = setup();
    apply({
      patches: [
        { op: 'add', node: record('grid', { role: 'grid', label: 'Orders', rowCount: 1000, columnCount: 20 }) },
        { op: 'add', node: record('row', { parent: 'grid', role: 'row', rowIndex: 41 }) },
        { op: 'add', node: record('cell', { parent: 'row', role: 'gridcell', label: 'Shipped', columnIndex: 7 }) }
      ]
    });

    expect(elementFor('grid').getAttribute('aria-rowcount')).toBe('1000');
    expect(elementFor('grid').getAttribute('aria-colcount')).toBe('20');
    expect(elementFor('row').getAttribute('aria-rowindex')).toBe('41');
    expect(elementFor('cell').getAttribute('aria-colindex')).toBe('7');
    // A cell is not given its row's index: ARIA reads it from the row.
    expect(elementFor('cell').getAttribute('aria-rowindex')).toBeNull();

    // A cell recycled into a grid that no longer says where it is must
    // not keep announcing the column it was in before.
    apply({ patches: [{ op: 'update', node: record('cell', { parent: 'row', role: 'gridcell', label: 'Shipped' }) }] });
    expect(elementFor('cell').getAttribute('aria-colindex')).toBeNull();
  });

  it('says a list whose selection is a set is multiselectable', () => {
    const { elementFor, apply } = setup();
    apply({
      patches: [{ op: 'add', node: record('n1', { role: 'listbox', label: 'Issues', states: ['multiselectable'] }) }]
    });
    expect(elementFor('n1').getAttribute('aria-multiselectable')).toBe('true');
  });

  it('says which link is the current one', () => {
    const { elementFor, apply } = setup();
    apply({ patches: [{ op: 'add', node: record('n1', { role: 'link', label: 'My issues', states: ['current'] }) }] });
    expect(elementFor('n1').getAttribute('aria-current')).toBe('true');
  });

  it('clears an attribute a record stopped saying', () => {
    const { elementFor, apply } = setup();
    const required = record('n1', { role: 'textbox', label: 'Name', states: ['required'] });
    apply({ patches: [{ op: 'add', node: required }] });
    apply({
      patches: [{ op: 'update', node: record('n1', { role: 'textbox', label: 'Name' }) }]
    });

    expect(elementFor('n1').getAttribute('aria-required')).toBeNull();
  });

  it('says a checkable role is not checked, rather than saying nothing', () => {
    // A control publishes `checked` when it is on and nothing when it is
    // off, which is the right shape for a state list and the wrong shape
    // for ARIA: on these roles the attribute is required, and an absent
    // one reads as "not a checkbox" rather than "not checked". A
    // `RadioGroup` in a native window is where this was noticed.
    const { elementFor, apply } = setup();
    apply({
      patches: [
        { op: 'add', node: record('n1', { role: 'radio', label: 'Newest first', states: ['checked'] }) },
        { op: 'add', node: record('n2', { role: 'radio', label: 'Title' }) },
        { op: 'add', node: record('n3', { role: 'switch', label: 'Wrap lines' }) },
        { op: 'add', node: record('n4', { role: 'button', label: 'Save' }) }
      ]
    });

    expect(elementFor('n1').getAttribute('aria-checked')).toBe('true');
    expect(elementFor('n2').getAttribute('aria-checked')).toBe('false');
    expect(elementFor('n3').getAttribute('aria-checked')).toBe('false');
    // Not every role has a checked state to report.
    expect(elementFor('n4').getAttribute('aria-checked')).toBeNull();
  });

  it('turns a checkable role back to false when it stops being checked', () => {
    const { elementFor, apply } = setup();
    apply({ patches: [{ op: 'add', node: record('n1', { role: 'checkbox', label: 'Wrap', states: ['checked'] }) }] });
    apply({ patches: [{ op: 'update', node: record('n1', { role: 'checkbox', label: 'Wrap' }) }] });

    expect(elementFor('n1').getAttribute('aria-checked')).toBe('false');
  });

  it('nests records under their parent, in index order', () => {
    const { elementFor, apply } = setup();
    apply({
      patches: [
        { op: 'add', node: record('list', { role: 'list', label: 'Notes' }) },
        { op: 'add', node: record('r0', { parent: 'list', index: 0, role: 'listitem', label: 'Row 0' }) },
        { op: 'add', node: record('r1', { parent: 'list', index: 1, role: 'listitem', label: 'Row 1' }) }
      ]
    });

    const list = elementFor('list');
    expect(list.children.map(child => child.getAttribute('aria-label'))).toEqual(['Row 0', 'Row 1']);

    // The first row leaves; the second takes its place, and the
    // reading order has to follow.
    apply({
      patches: [
        { op: 'remove', id: 'r0' },
        { op: 'update', node: record('r1', { parent: 'list', index: 0, role: 'listitem', label: 'Row 1' }) }
      ]
    });
    expect(list.children.map(child => child.getAttribute('aria-label'))).toEqual(['Row 1']);
  });

  it('positions elements over the canvas from the boxes it is sent', () => {
    const { container, elementFor, apply } = setup();
    apply({
      patches: [{ op: 'add', node: record('n1', { role: 'button', label: 'Save' }) }],
      boxes: [{ id: 'n1', box: { x: 12, y: 40, width: 80, height: 32 } }]
    });

    const element = elementFor('n1');
    expect(element.style.left).toBe('12px');
    expect(element.style.top).toBe('40px');
    expect(element.style.width).toBe('80px');
    expect(element.style.height).toBe('32px');
    // The container sits exactly over the canvas, so the boxes are
    // already in the right coordinate space.
    expect(container.style.left).toBe('24px');
    expect(container.style.top).toBe('16px');
  });

  it('offsets a nested element from its parent, so its rectangle stands where the box is', () => {
    // Every element is absolutely positioned inside its parent, so a
    // child written in canvas coordinates stood a parent's offset too
    // low: the bar's slider measured at y=1496 on an 813px page.
    const { elementFor, apply } = setup();
    apply({
      patches: [
        { op: 'add', node: record('bar', { role: 'region', label: 'Now playing' }) },
        { op: 'add', node: record('seek', { parent: 'bar', index: 0, role: 'slider', label: 'Seek' }) }
      ],
      boxes: [
        { id: 'bar', box: { x: 0, y: 700, width: 1280, height: 88 } },
        { id: 'seek', box: { x: 300, y: 740, width: 400, height: 26 } }
      ]
    });
    expect(elementFor('bar').style.top).toBe('700px');
    expect(elementFor('seek').style.left).toBe('300px');
    expect(elementFor('seek').style.top).toBe('40px');

    // The parent moves and the child's box does not: its offset follows.
    apply({ boxes: [{ id: 'bar', box: { x: 0, y: 600, width: 1280, height: 88 } }] });
    expect(elementFor('seek').style.top).toBe('140px');
  });

  it('moves DOM focus to follow the app, and back to the canvas when nothing has it', () => {
    const { elementFor, doc, canvas, actions, apply } = setup();
    apply({
      patches: [{ op: 'add', node: record('n1', { role: 'button', label: 'Save' }) }],
      focused: 'n1'
    });

    expect(doc.activeElement).toBe(elementFor('n1'));
    // Focus the mirror moved itself is not an assistive technology
    // moving it, so nothing goes back to the runtime.
    expect(actions).toEqual([]);

    apply({ focused: null });
    expect(doc.activeElement).toBe(canvas);
  });

  it('reports focus an assistive technology moved itself', () => {
    const { elementFor, actions, apply } = setup();
    apply({
      patches: [
        { op: 'add', node: record('n1', { role: 'button', label: 'Save' }) },
        { op: 'add', node: record('n2', { index: 1, role: 'button', label: 'Cancel' }) }
      ],
      focused: 'n1'
    });

    elementFor('n2').focus();

    expect(actions).toEqual([{ id: 'n2', action: 'focus' }]);
  });

  it('sends a press as a click action', () => {
    const { elementFor, actions, apply } = setup();
    apply({ patches: [{ op: 'add', node: record('n1', { role: 'button', label: 'Save' }) }] });

    elementFor('n1').dispatch('click');

    expect(actions).toEqual([{ id: 'n1', action: 'click' }]);
  });

  it('forwards keys that reached a mirrored element', () => {
    const { elementFor, keys, apply } = setup();
    apply({ patches: [{ op: 'add', node: record('n1', { role: 'button', label: 'Save' }) }], focused: 'n1' });

    elementFor('n1').dispatch('keydown', { key: 'Enter' });
    elementFor('n1').dispatch('keyup', { key: 'Enter' });

    expect(keys).toEqual(['down:Enter', 'up:Enter']);
  });

  /**
   * VoiceOver's VO+Shift+M asks an element for its menu, and the browser
   * hands the page that request as a `contextmenu`. The browser's own
   * menu is for an element nobody can see, so it is held back, and the
   * request goes to the node.
   */
  it('passes a key a browser aimed at an element on as an action there, and not as a key', () => {
    const { apply, actions, keys, elementFor } = setup();
    apply({
      patches: [
        { op: 'add', node: record('name', { role: 'textbox', label: 'Name' }) },
        { op: 'add', node: record('volume', { index: 1, role: 'slider', label: 'Volume', valueNow: 3 }) },
        { op: 'add', node: record('dialog', { index: 2, role: 'dialog', label: 'Settings' }) }
      ],
      focused: 'name'
    });
    // What Chrome and Safari make of an increment and a decrement asked of a slider, focused or not.
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) {
      expect(elementFor('volume').dispatch('keydown', { key }).defaultPrevented).toBe(true);
      elementFor('volume').dispatch('keyup', { key });
    }
    // And Safari of VoiceOver's scrub to dismiss.
    elementFor('dialog').dispatch('keydown', { key: 'Escape' });
    expect(actions).toEqual([
      { id: 'volume', action: 'increment' },
      { id: 'volume', action: 'decrement' },
      { id: 'volume', action: 'increment' },
      { id: 'volume', action: 'decrement' },
      { id: 'dialog', action: 'key', value: 'Escape' }
    ]);
    expect(keys).toEqual([]);

    // A key pressed is on its way to what has focus, slider or not.
    actions.length = 0;
    elementFor('name').dispatch('keydown', { key: 'ArrowRight' });
    expect(keys).toEqual(['down:ArrowRight']);
    expect(actions).toEqual([]);
  });

  it.each([
    ['Safari on a system in Arabic', { navigator: { vendor: 'Apple Computer, Inc.', language: 'ar-EG' } }],
    [
      'Chrome on a page that reads right to left',
      { navigator: { vendor: 'Google Inc.', language: 'en' }, getComputedStyle: () => ({ direction: 'rtl' }) }
    ]
  ])('reads the arrows across the other way for %s', (_name, view) => {
    const { doc, apply, actions, elementFor } = setup();
    Object.assign(doc.defaultView, view);
    apply({ patches: [{ op: 'add', node: record('volume', { role: 'slider', label: 'Volume', valueNow: 3 }) }] });
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp']) {
      elementFor('volume').dispatch('keydown', { key });
    }
    expect(actions).toEqual([
      { id: 'volume', action: 'increment' },
      { id: 'volume', action: 'decrement' },
      { id: 'volume', action: 'increment' }
    ]);
  });

  it('follows the canvas as the window resizes, an event whose target is the window and no node', () => {
    const { doc, canvas, container } = setup();
    canvas.getBoundingClientRect = () => ({ left: 8, top: 4, width: 640, height: 480 }) as DOMRect;
    const resize = doc.defaultView.addEventListener.mock.calls.find(([type]) => type === 'resize')![1];
    resize({ target: doc.defaultView });
    expect([container.style.left, container.style.width, container.style.height]).toEqual(['8px', '640px', '480px']);
  });

  describe('scroll containers', () => {
    const list = (rows: number, scrollY = 0): Partial<UiSemanticsUpdate> => ({
      patches: [
        { op: 'add', node: record('list', { role: 'list' }) },
        ...Array.from({ length: rows }, (_, index) => ({
          op: 'add' as const,
          node: record(`row${index}`, { parent: 'list', index, role: 'listitem', label: `Row ${index}` })
        }))
      ],
      boxes: [
        { id: 'list', box: { x: 10, y: 20, width: 100, height: 60 } },
        ...Array.from({ length: rows }, (_, index) => ({
          id: `row${index}`,
          box: { x: 10, y: 20 + index * 30 - scrollY, width: 100, height: 30 },
          ...(scrollY === 0 ? {} : { scrolled: { x: 0, y: scrollY } })
        }))
      ],
      scrolls: [{ id: 'list', x: 0, y: scrollY, width: 100, height: rows * 30 }]
    });

    it('scrolls the element of one, and leaves what is in it where it is', () => {
      const { apply, elementFor, actions } = setup();
      apply(list(10));
      expect(elementFor('list').style.overflow).toBe('auto');
      expect(elementFor('row9').style.top).toBe('270px');
      const before = elementFor('row9').styleWrites.length;
      apply({ scrolls: [{ id: 'list', x: 0, y: 90, width: 100, height: 300 }] });
      expect(elementFor('list').scrollTop).toBe(90);
      expect(elementFor('row9').styleWrites).toHaveLength(before);
      // Its own doing, so nothing to tell the app.
      expect(actions).toEqual([]);
    });

    it('has them all where they are once what scrolls an element has loaded', async () => {
      const { mirror, apply, elementFor, actions } = setup();
      (mirror as unknown as { reader: null }).reader = null;
      apply(list(10));
      apply({ patches: [{ op: 'add', node: record('volume', { index: 1, role: 'slider', valueNow: 3 }) }] });
      apply({ scrolls: [{ id: 'list', x: 0, y: 90, width: 100, height: 300 }] });
      elementFor('volume').dispatch('keydown', { key: 'ArrowUp' });
      expect(elementFor('list').scrollTop).toBe(0);
      await vi.waitFor(() => expect(elementFor('list').scrollTop).toBe(90));
      expect(actions).toEqual([{ id: 'volume', action: 'increment' }]);
    });

    it('keeps the rows in order in front of what marks where the content ends', () => {
      const { apply, elementFor } = setup();
      apply(list(3));
      const node = (id: string, index: number) => ({
        op: 'add' as const,
        node: record(id, { parent: 'list', index, role: 'listitem', label: id })
      });
      // The last one's place is taken before the ones ahead of it have come.
      apply({ patches: [node('late', 5), node('first', 0), node('fourth', 4)] });
      expect(elementFor('list').children.map(child => child.attributes.get('aria-label') ?? 'end')).toEqual([
        'first',
        'Row 0',
        'Row 1',
        'Row 2',
        'fourth',
        'late',
        'end'
      ]);
    });

    it('places a row first told of while the list is scrolled where it is in the list', () => {
      const { apply, elementFor } = setup();
      apply(list(10, 120));
      expect(elementFor('row9').style.top).toBe('270px');
      expect(elementFor('list').scrollTop).toBe(120);
    });

    it('tells the app where an assistive technology scrolled one', () => {
      vi.useFakeTimers();
      try {
        const { apply, elementFor, actions } = setup();
        apply(list(10));
        elementFor('list').scrollTop = 200;
        expect(actions).toEqual([{ id: 'list', action: 'scroll', x: 0, y: 200 }]);

        // An answer to the first step of a longer scroll does not stop it there.
        apply({ scrolls: [{ id: 'list', x: 0, y: 100, width: 100, height: 300 }] });
        expect(elementFor('list').scrollTop).toBe(200);
        vi.advanceTimersByTime(1000);
        expect(elementFor('list').scrollTop).toBe(100);
        expect(actions).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not take a reader back to where an app still drawing had it', () => {
      vi.useFakeTimers();
      try {
        const { apply, elementFor } = setup();
        const answer = (y: number) => apply({ scrolls: [{ id: 'list', x: 0, y, width: 100, height: 300 }] });
        apply(list(10));
        elementFor('list').scrollTop = 90;
        elementFor('list').scrollTop = 200;
        // The frame for the first of the two, and a long one for the second.
        answer(90);
        vi.advanceTimersByTime(400);
        expect(elementFor('list').scrollTop).toBe(200);
        answer(200);
        // Answered, so the app's own next place is taken at once.
        answer(120);
        expect(elementFor('list').scrollTop).toBe(120);
      } finally {
        vi.useRealTimers();
      }
    });

    it('clips one again once its content fits', () => {
      const { apply, elementFor } = setup();
      apply(list(10, 120));
      apply({ scrolls: [{ id: 'list', x: 0, y: 0, width: 100, height: 60 }] });
      expect(elementFor('list').style.overflow).toBe('clip');
      expect(elementFor('list').scrollTop).toBe(0);
    });

    it('holds a stretch of a list longer than a browser can place, and moves on through it', () => {
      const { apply, elementFor, actions } = setup();
      const at = (y: number): Partial<UiSemanticsUpdate> => ({
        boxes: [{ id: 'row', box: { x: 0, y: 40, width: 100, height: 30 }, scrolled: { x: 0, y } }],
        scrolls: [{ id: 'list', x: 0, y, width: 100, height: 300_000_000 }]
      });
      apply({
        patches: [
          { op: 'add', node: record('list', { role: 'list' }) },
          { op: 'add', node: record('row', { parent: 'list', role: 'listitem', label: 'Row' }) }
        ],
        ...at(0),
        boxes: [{ id: 'list', box: { x: 0, y: 0, width: 100, height: 60 } }, ...at(0).boxes!]
      });
      for (const y of [1000, 7_999_999, 8_000_000, 150_000_000, 299_999_940]) {
        apply(at(y));
        const { scrollTop, children } = elementFor('list');
        // On screen 40 down, wherever the stretch starts, and in reach of every browser.
        expect(parseFloat(elementFor('row').style.top!) - scrollTop).toBe(40);
        expect(scrollTop).toBeLessThan(12_000_000);
        expect(children.at(-1)!.style.height).toBe('12000000px');
      }
      elementFor('list').scrollTop -= 500;
      expect(actions).toEqual([{ id: 'list', action: 'scroll', x: 0, y: 299_999_440 }]);
    });
  });

  it('turns a screen reader asking for a menu into a showMenu action, and holds back the browser menu', () => {
    const { elementFor, actions, apply } = setup();
    apply({ patches: [{ op: 'add', node: record('n1', { role: 'button', label: 'Save' }) }] });

    expect(elementFor('n1').dispatch('contextmenu', { timeStamp: 5000 }).defaultPrevented).toBe(true);
    expect(actions).toEqual([{ id: 'n1', action: 'showMenu' }]);
  });

  /**
   * The ask and the answer `gesso-testing/playwright` presses by: an
   * event on the element each way, so a tool in the page needs nothing
   * of the app's but the mirror.
   */
  it('passes on a tool asking for an element to be revealed, and tells the element what a press would reach', () => {
    const { elementFor, actions, apply } = setup();
    apply({
      patches: [
        { op: 'add', node: record('n1', { role: 'button', label: 'Save' }) },
        { op: 'add', node: record('n2', { role: 'dialog', label: 'Discard?', index: 1 }) }
      ]
    });
    const reached: unknown[] = [];
    elementFor('n1').addEventListener('gesso-reached', event =>
      reached.push((event as unknown as { detail: unknown }).detail)
    );

    elementFor('n1').dispatch('gesso-reveal');
    expect(actions).toEqual([{ id: 'n1', action: 'reveal' }]);

    // The dialog's own text, which has no record and no element.
    apply({ reached: ['n1', 'n2:0:fragment:1'] });
    apply({ reached: ['n1', 'n3:0'] });
    apply({ reached: ['n1', undefined] });
    expect(reached).toEqual([elementFor('n2'), null, null]);
  });

  /**
   * A mirrored element holds the page's focus under a screen reader, and
   * a copy then lands on it and not on the canvas. It is answered with
   * the text selected on the canvas, as a copy on the canvas is.
   */
  it('answers a copy on a mirrored element with the canvas selection, and leaves an empty one alone', () => {
    let selected = 'Subject line';
    const { doc, elementFor, apply } = setup(null, () => selected);
    apply({ patches: [{ op: 'add', node: record('n1', { role: 'button', label: 'Save' }) }] });
    const written: [string, string][] = [];
    const clipboardData = {
      getData: () => '',
      setData: (type: string, value: string) => void written.push([type, value])
    };

    // The browser aims it at the body, not the focused element.
    elementFor('n1').focus();
    expect(doc.dispatch('copy', { clipboardData }).defaultPrevented).toBe(true);
    expect(written).toEqual([['text/plain', 'Subject line']]);

    selected = '';
    expect(doc.dispatch('copy', { clipboardData }).defaultPrevented).toBe(false);
    expect(written).toHaveLength(1);

    // Focus on the canvas is the editing proxy's to answer.
    selected = 'Subject line';
    doc.activeElement = doc.body;
    expect(doc.dispatch('copy', { clipboardData }).defaultPrevented).toBe(false);
  });

  /**
   * The Menu key and Shift+F10 reach the app as keys, which ask for the
   * focused node's menu; the browser follows them with a `contextmenu`,
   * which must not ask again.
   */
  it('asks nothing for the contextmenu a Menu key or Shift+F10 brings with it', () => {
    const { elementFor, actions, keys, apply } = setup();
    apply({ patches: [{ op: 'add', node: record('n1', { role: 'button', label: 'Save' }) }], focused: 'n1' });

    elementFor('n1').dispatch('keydown', { key: 'F10', shiftKey: true, timeStamp: 1000 });
    expect(elementFor('n1').dispatch('contextmenu', { timeStamp: 1010 }).defaultPrevented).toBe(true);
    elementFor('n1').dispatch('keyup', { key: 'ContextMenu', timeStamp: 3000 });
    elementFor('n1').dispatch('contextmenu', { timeStamp: 3005 });
    expect(actions).toEqual([]);
    expect(keys).toEqual(['down:F10', 'up:ContextMenu']);

    // A while later, the reader asks: that one goes through.
    elementFor('n1').dispatch('contextmenu', { timeStamp: 6000 });
    expect(actions).toEqual([{ id: 'n1', action: 'showMenu' }]);
  });

  it('leaves a focused editable to the editing proxy, and describes it there', () => {
    const editing = fakeEditing(true);
    const { elementFor, doc, apply } = setup(editing);
    const field = record('n1', { role: 'textbox', label: 'Email', valueText: 'ada@example.com' });
    apply({ patches: [{ op: 'add', node: field }], focused: 'n1' });

    // The hidden textarea keeps DOM focus: it is the only element an
    // IME will compose into.
    expect(doc.activeElement).not.toBe(elementFor('n1'));
    expect(editing.described?.label).toBe('Email');
    expect(editing.focused).toBe(1);
  });

  /**
   * A combobox keeps focus in its field while a highlight walks the
   * list, so the highlighted option is named by id from the element
   * that has focus: the record's own element, or the editing proxy when
   * the combobox is a text field.
   */
  it('points at the active descendant by DOM id, from the element and from the proxy', () => {
    const editing = fakeEditing(true);
    const { elementFor, apply } = setup(editing);
    const field = record('n1', { role: 'combobox', label: 'Assignee', states: ['expanded'], activeDescendant: 'n3' });
    apply({
      patches: [
        { op: 'add', node: field },
        { op: 'add', node: record('n2', { role: 'listbox', label: 'People', index: 1 }) },
        { op: 'add', node: record('n3', { role: 'option', label: 'Ada', parent: 'n2' }) }
      ],
      focused: 'n1'
    });

    const option = elementFor('n3');
    expect(option.id).not.toBe('');
    expect(elementFor('n1').getAttribute('aria-activedescendant')).toBe(option.id);
    expect(editing.activeDescendant).toBe(option.id);

    apply({ patches: [{ op: 'update', node: record('n1', { role: 'combobox', label: 'Assignee' }) }] });
    expect(elementFor('n1').getAttribute('aria-activedescendant')).toBeNull();
    expect(editing.activeDescendant).toBeUndefined();
  });

  it('keeps the words of a container with no role in step with its label, and its children', () => {
    const { elementFor, apply } = setup(fakeEditing(false));
    apply({
      patches: [
        { op: 'add', node: record('row', { label: 'Changes, 0 files' }) },
        { op: 'add', node: record('count', { parent: 'row', index: 0, label: '0' }) }
      ]
    });
    apply({ patches: [{ op: 'update', node: record('row', { label: 'Changes, 18 files' }) }] });
    expect(elementFor('row').textContent).toBe('Changes, 18 files');
    expect(elementFor('count').parent).toBe(elementFor('row'));
  });

  it('puts words a container is given after its children in front of them', () => {
    const { elementFor, apply } = setup(fakeEditing(false));
    apply({
      patches: [
        { op: 'add', node: record('title', { role: 'heading' }) },
        { op: 'add', node: record('edit', { parent: 'title', index: 0, role: 'button', label: 'Edit' }) }
      ]
    });
    apply({ patches: [{ op: 'update', node: record('title', { role: 'heading', label: 'Settings' }) }] });
    expect(elementFor('title').textContent).toBe('Settings');
    expect(elementFor('edit').parent).toBe(elementFor('title'));
    // And taken back out of what is read when they go.
    apply({ patches: [{ op: 'update', node: record('title', { role: 'heading' }) }] });
    expect(elementFor('title').textContent).toBe('');
    expect(elementFor('edit').parent).toBe(elementFor('title'));
  });

  it('says which way a tablist runs when it is not the way its role assumes, and stops saying it', () => {
    const { elementFor, apply } = setup(fakeEditing(false));
    apply({
      patches: [{ op: 'add', node: record('n1', { role: 'tablist', label: 'Sidebar views', orientation: 'vertical' }) }]
    });
    expect(elementFor('n1').getAttribute('aria-orientation')).toBe('vertical');
    apply({ patches: [{ op: 'update', node: record('n1', { role: 'tablist', label: 'Sidebar views' }) }] });
    expect(elementFor('n1').getAttribute('aria-orientation')).toBeNull();
  });

  it('says the language a record is in, and stops saying it', () => {
    const { elementFor, apply } = setup(fakeEditing(false));
    apply({ patches: [{ op: 'add', node: record('n1', { label: '直角', lang: 'ja' }) }] });
    expect(elementFor('n1').getAttribute('lang')).toBe('ja');
    apply({ patches: [{ op: 'update', node: record('n1', { label: '直角' }) }] });
    expect(elementFor('n1').getAttribute('lang')).toBeNull();
  });

  it('names the list a combobox controls by DOM id, and says it suggests, from the element and from the proxy', () => {
    const editing = fakeEditing(true);
    const { elementFor, apply } = setup(editing);
    const field = record('n1', {
      role: 'combobox',
      label: 'Assignee',
      states: ['expanded'],
      controls: 'n2',
      autocomplete: 'list'
    });
    apply({
      patches: [
        { op: 'add', node: field },
        { op: 'add', node: record('n2', { role: 'listbox', label: 'People', index: 1 }) }
      ],
      focused: 'n1'
    });

    const list = elementFor('n2');
    expect(list.id).not.toBe('');
    expect(elementFor('n1').getAttribute('aria-controls')).toBe(list.id);
    expect(elementFor('n1').getAttribute('aria-autocomplete')).toBe('list');
    expect(editing.controls).toBe(list.id);
    expect(editing.described?.autocomplete).toBe('list');

    apply({ patches: [{ op: 'update', node: record('n1', { role: 'combobox', label: 'Assignee' }) }] });
    expect(elementFor('n1').getAttribute('aria-controls')).toBeNull();
    expect(elementFor('n1').getAttribute('aria-autocomplete')).toBeNull();
    expect(editing.controls).toBeUndefined();
  });

  it('clears the proxy description when focus leaves the field', () => {
    const editing = fakeEditing(false);
    const { apply } = setup(editing);
    editing.described = record('n1', { role: 'textbox', label: 'Email' });
    apply({ focused: null });

    expect(editing.described).toBeNull();
  });

  it('removes its container on dispose', () => {
    const { mirror, container, doc } = setup();
    mirror.dispose();

    expect(doc.body.children).not.toContain(container);
  });
});

describe('a labelled container and its children', () => {
  /**
   * The bug this pins: `describe` writes `element.textContent`, and
   * assigning `textContent` replaces every child node an element has,
   * elements included. A container that carries a role and a label
   * therefore loses whatever the mirror had already put inside it, and
   * a screen reader is told the container exists and nothing about
   * what is in it.
   *
   * Found on Segue's artist page, whose four tabs were absent from the
   * accessibility tree while drawing correctly on screen: a `tablist`
   * and a `tabpanel` were both leaves. It is not specific to tabs. Any
   * labelled `group`, `region` or `list` is a container, and the
   * screenshot gate cannot see this because the pixels are right.
   */
  it('keeps the children of a container that has a role and a label', () => {
    const { elementFor, apply } = setup();
    apply({
      patches: [
        { op: 'add', node: record('tabs', { role: 'tablist', label: 'What this artist has made' }) },
        { op: 'add', node: record('t0', { parent: 'tabs', index: 0, role: 'tab', label: 'Tracks' }) },
        { op: 'add', node: record('t1', { parent: 'tabs', index: 1, role: 'tab', label: 'Albums' }) }
      ]
    });
    const tabs = elementFor('tabs');
    expect(tabs.getAttribute('aria-label')).toBe('What this artist has made');
    expect(tabs.children.map(child => child.getAttribute('aria-label'))).toEqual(['Tracks', 'Albums']);
  });

  it('keeps them when the container is described again after they arrive', () => {
    // The order that actually happens: the container is placed, its
    // children are placed, and then something about the container
    // changes and it is described a second time.
    const { elementFor, apply } = setup();
    apply({
      patches: [
        { op: 'add', node: record('panel', { role: 'tabpanel', label: 'Tracks' }) },
        { op: 'add', node: record('row', { parent: 'panel', index: 0, role: 'button', label: 'A track' }) }
      ]
    });
    apply({ patches: [{ op: 'update', node: record('panel', { role: 'tabpanel', label: 'Albums' }) }] });
    const panel = elementFor('panel');
    expect(panel.getAttribute('aria-label')).toBe('Albums');
    expect(panel.children.map(child => child.getAttribute('aria-label'))).toEqual(['A track']);
  });
});

/**
 * What a scroll costs the main thread.
 *
 * A scroll marks the scroll container's transform, which counts as a
 * laid-out frame, so the render worker sends every moved box on every
 * scroll frame. Whatever `apply` does per box it therefore does sixty
 * times a second on the one thread the worker configuration exists to
 * keep idle, and a style write is not free even when the value is
 * unchanged: it invalidates that element's style either way.
 *
 * These specs count assignments rather than read values back, because
 * the end state was already correct before the fix — what was wrong was
 * how much work it took to get there.
 */
describe('the cost of a frame', () => {
  /** A list of rows, positioned, with the setup writes forgotten. */
  function scrollingList() {
    const harness = setup();
    harness.apply({
      patches: [
        { op: 'add', node: record('list', { role: 'list', label: 'Notes' }) },
        { op: 'add', node: record('r0', { parent: 'list', index: 0, role: 'listitem', label: 'Row 0' }) },
        { op: 'add', node: record('r1', { parent: 'list', index: 1, role: 'listitem', label: 'Row 1' }) },
        { op: 'add', node: record('r2', { parent: 'list', index: 2, role: 'listitem', label: 'Row 2' }) }
      ],
      boxes: [
        { id: 'list', box: { x: 0, y: 100, width: 300, height: 400 } },
        { id: 'r0', box: { x: 8, y: 108, width: 284, height: 40 } },
        { id: 'r1', box: { x: 8, y: 152, width: 284, height: 40 } },
        { id: 'r2', box: { x: 8, y: 196, width: 284, height: 40 } }
      ]
    });
    const rows = ['r0', 'r1', 'r2'].map(harness.elementFor);
    const list = harness.elementFor('list');
    for (const element of [list, ...rows]) {
      element.styleWrites.length = 0;
    }
    return { ...harness, list, rows };
  }

  it('writes nothing the second time the same boxes arrive', () => {
    const { list, rows, apply } = scrollingList();

    apply({
      boxes: [
        { id: 'list', box: { x: 0, y: 100, width: 300, height: 400 } },
        { id: 'r0', box: { x: 8, y: 108, width: 284, height: 40 } },
        { id: 'r1', box: { x: 8, y: 152, width: 284, height: 40 } },
        { id: 'r2', box: { x: 8, y: 196, width: 284, height: 40 } }
      ]
    });

    expect(list.styleWrites).toEqual([]);
    expect(rows.map(row => row.styleWrites)).toEqual([[], [], []]);
  });

  it('writes nothing for the rows of a list that scrolled with its container', () => {
    // The shape a scroll actually has: the container and everything
    // inside it move by one identical delta. Each row's offset *from
    // its parent* is therefore exactly what it was, and the row is
    // carried along by the DOM without being told anything.
    const { list, rows, apply } = scrollingList();

    apply({
      boxes: [
        { id: 'list', box: { x: 0, y: 80, width: 300, height: 400 } },
        { id: 'r0', box: { x: 8, y: 88, width: 284, height: 40 } },
        { id: 'r1', box: { x: 8, y: 132, width: 284, height: 40 } },
        { id: 'r2', box: { x: 8, y: 176, width: 284, height: 40 } }
      ]
    });

    expect(rows.map(row => row.styleWrites)).toEqual([[], [], []]);
    // The container itself moved, and that it is told about.
    expect(list.styleWrites).toEqual(['left:0px', 'top:80px', 'width:300px', 'height:400px']);
    expect(rows[1].style.top).toBe('52px');
  });

  it('ignores a subpixel change that rounds to the pixel already written', () => {
    // The worker compares boxes exactly, so a third of a pixel of drift
    // arrives here as a change. Rounded, it is the string that is
    // already on the element.
    const { list, apply } = scrollingList();

    apply({ boxes: [{ id: 'list', box: { x: 0.2, y: 100.1, width: 300.4, height: 399.9 } }] });

    expect(list.styleWrites).toEqual([]);
    expect(list.style.top).toBe('100px');
  });

  it('still repositions a child when only its parent moved', () => {
    // The correctness property none of the skipping may cost: after
    // `apply` returns, every element's offset is right relative to its
    // parent. A row whose own box did not change still has to give back
    // the distance its parent travelled.
    const { rows, apply } = scrollingList();

    apply({ boxes: [{ id: 'list', box: { x: 0, y: 300, width: 300, height: 400 } }] });

    expect(rows.map(row => row.style.top)).toEqual(['-192px', '-148px', '-104px']);
  });

  it('positions a child once when parent and child both moved, whichever order they arrive in', () => {
    // Two different deltas, so the row genuinely needs a write. It
    // needs exactly one: repositioning it for its parent as well wrote
    // an offset computed from the parent's new box and the row's old
    // one, which was a value the row was never meant to have.
    for (const reversed of [false, true]) {
      const { rows, apply } = scrollingList();
      const boxes = [
        { id: 'list', box: { x: 0, y: 60, width: 300, height: 400 } },
        { id: 'r1', box: { x: 8, y: 132, width: 284, height: 40 } }
      ];

      apply({ boxes: reversed ? [...boxes].reverse() : boxes });

      expect(rows[1].styleWrites).toEqual(['left:8px', 'top:72px', 'width:284px', 'height:40px']);
      // The rows this update said nothing about are repositioned for
      // the parent that moved under them, once each.
      expect(rows[0].styleWrites).toEqual(['left:8px', 'top:48px', 'width:284px', 'height:40px']);
      expect(rows[2].styleWrites).toEqual(['left:8px', 'top:136px', 'width:284px', 'height:40px']);
    }
  });

  it('keeps the offset of a reparented element right, cache and all', () => {
    // The cache holds what was written, not the box it came from, so
    // the offset is recomputed against whichever parent the record
    // names now. Moving the row to a container at a different origin
    // changes that offset, and the write happens.
    const { rows, apply } = scrollingList();
    apply({
      patches: [{ op: 'add', node: record('other', { index: 1, role: 'list', label: 'Archive' }) }],
      boxes: [{ id: 'other', box: { x: 0, y: 500, width: 300, height: 200 } }]
    });

    apply({
      patches: [{ op: 'update', node: record('r1', { parent: 'other', index: 0, role: 'listitem', label: 'Row 1' }) }]
    });

    expect(rows[1].style.top).toBe('-348px');
  });
});
