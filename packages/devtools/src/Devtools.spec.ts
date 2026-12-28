import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DevtoolsEvent, DevtoolsRequest } from 'gesso-framework';
import { mountDevtools, type DevtoolsOptions } from './Devtools';
import { connectDevtools, type DevtoolsApp } from './DevtoolsHook';
import { ENVELOPE_SOURCE } from './PanelProtocol';

type Listener = (event: never) => void;

/** Something with listeners, dispatched to by hand: this suite runs in Node. */
class Target {
  private readonly listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, (this.listeners.get(type) ?? new Set()).add(listener));
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }
  dispatch(type: string, event: object = {}): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event as never);
    }
  }
  listening(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

/** As much of an element as the pane and the panel in it use. */
class Fake extends Target {
  readonly style: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  children: Fake[] = [];
  parent: Fake | null = null;
  shadow: Fake | null = null;
  className = '';
  hidden = false;
  title = '';
  checked = false;
  box = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
  private text = '';

  constructor(
    readonly ownerDocument: FakeDocument,
    readonly tag: string
  ) {
    super();
  }
  readonly classList = {
    add: (name: string) => {
      this.className = `${this.className} ${name}`;
    }
  };
  attachShadow(): Fake {
    return (this.shadow = new Fake(this.ownerDocument, '#shadow'));
  }
  append(...children: Fake[]): void {
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
    }
  }
  appendChild(child: Fake): void {
    this.append(child);
  }
  remove(): void {
    if (this.parent !== null) {
      this.parent.children = this.parent.children.filter(child => child !== this);
      this.parent = null;
    }
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  setPointerCapture(): void {}
  getBoundingClientRect() {
    return this.box;
  }
  get textContent(): string {
    return this.text + this.children.map(child => child.textContent).join('');
  }
  set textContent(value: string) {
    this.children = [];
    this.text = value;
  }
  /** Every element under this one, into shadow roots as well. */
  all(): Fake[] {
    return [this, ...(this.shadow?.all() ?? []), ...this.children.flatMap(child => child.all())];
  }
}

class FakeDocument extends Target {
  readonly body = new Fake(this, 'body');
  createElement(tag: string): Fake {
    return new Fake(this, tag);
  }
  createElementNS(_: string, tag: string): Fake {
    return new Fake(this, tag);
  }
  createTextNode(text: string): Fake {
    const node = new Fake(this, '#text');
    node.textContent = text;
    return node;
  }
}

class FakeWindow extends Target {
  readonly document = new FakeDocument();
  readonly navigator = { webdriver: false, userAgent: 'Firefox on Linux' };
  readonly location = { origin: 'http://localhost' };
  readonly posted: unknown[] = [];
  innerWidth = 1000;
  innerHeight = 800;
  constructor(readonly sessionStorage = storage()) {
    super();
  }
  postMessage(message: unknown): void {
    this.posted.push(message);
  }
  /** A press of the devtools' key, and whether it went on to the application. */
  press(more: object = {}): boolean {
    let stopped = false;
    this.dispatch('keydown', {
      key: 'D',
      code: 'KeyD',
      altKey: true,
      shiftKey: true,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => {},
      stopImmediatePropagation: () => (stopped = true),
      ...more
    });
    return !stopped;
  }
  named(name: string): Fake | undefined {
    return this.document.body.all().find(element => element.className.split(' ').includes(name));
  }
  /** A button in the panel or the corner, by what it says. */
  button(label: string): Fake {
    return this.document.body
      .all()
      .find(
        element =>
          element.tag === 'button' && [element.textContent, element.attributes.get('aria-label')].includes(label)
      )!;
  }
}

function storage() {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value)
  };
}

/** An application that fills the window, or the box it is given. */
function application(win: FakeWindow, box?: Partial<Fake['box']>) {
  const requests: DevtoolsRequest[] = [];
  let listener: ((event: DevtoolsEvent) => void) | null = null;
  const element = new Fake(win.document, 'div');
  element.box = { top: 0, left: 0, right: 1000, bottom: 800, width: 1000, height: 800, ...box };
  const app: DevtoolsApp & { element: HTMLElement | undefined } = {
    element: element as unknown as HTMLElement,
    devtools: request => requests.push(request),
    onDevtools: next => {
      listener = next;
    }
  };
  return {
    app,
    element,
    requests,
    asked: (kind: string) => requests.filter(request => request.kind === kind),
    emit: (event: DevtoolsEvent) => listener?.(event),
    draw: (component = 'App') =>
      listener?.({
        kind: 'tree',
        tree: { nodes: 1, subscriptions: 0, root: { id: 'app', type: 'column', component, children: [] } }
      })
  };
}

const mount = (win: FakeWindow, app: DevtoolsApp, options: DevtoolsOptions = {}) =>
  mountDevtools(app, { window: win as unknown as Window, ...options });

afterEach(() => vi.useRealTimers());

describe('mountDevtools', () => {
  it('asks the application for nothing until it is opened, and for nothing once it is closed', () => {
    const win = new FakeWindow();
    const { app, requests, asked, draw } = application(win);
    const devtools = mount(win, app);
    expect(requests).toEqual([]);
    expect(win.named('gesso-devtools-dock')).toBeUndefined();

    devtools.open();
    expect(asked('watchTree')).toEqual([{ kind: 'watchTree', enabled: true }]);
    draw();
    expect(win.named('tree')!.textContent).toContain('<App>');

    devtools.close();
    expect(devtools.opened).toBe(false);
    for (const kind of ['watchTree', 'console', 'watchFrames', 'inspector']) {
      expect(asked(kind).at(-1), kind).toEqual({ kind, enabled: false });
    }
    expect(win.named('gesso-devtools-dock')).toBeUndefined();
  });

  it('opens from the button, which steps aside, and from the key, which the application does not hear', () => {
    const win = new FakeWindow();
    const devtools = mount(win, application(win).app);
    const corner = win.named('gesso-devtools-button')!;
    expect(win.button('Open Gesso devtools').title).toBe('Gesso devtools (Alt+Shift+D)');

    win.button('Open Gesso devtools').dispatch('click');
    expect(devtools.opened).toBe(true);
    expect(corner.hidden).toBe(true);
    expect(win.press()).toBe(false);
    expect(devtools.opened).toBe(false);
    expect(corner.hidden).toBe(false);

    // With Option held, a Mac's D types something else.
    expect(win.press({ key: 'Î' })).toBe(false);
    expect(devtools.opened).toBe(true);
    // Held down, it is one press.
    expect(win.press({ repeat: true })).toBe(false);
    expect(devtools.opened).toBe(true);
    expect(win.press({ ctrlKey: true })).toBe(true);
    expect(win.press({ key: 'E', code: 'KeyE' })).toBe(true);
  });

  it('has no button in a browser a test drives, unless one is asked for, and takes another key', () => {
    const driven = new FakeWindow();
    driven.navigator.webdriver = true;
    const devtools = mount(driven, application(driven).app, { shortcut: 'Mod+J' });
    expect(driven.named('gesso-devtools-button')).toBeUndefined();
    expect(driven.press()).toBe(true);
    driven.press({ key: 'j', code: 'KeyJ', altKey: false, shiftKey: false, ctrlKey: true });
    expect(devtools.opened).toBe(true);

    const asked = new FakeWindow();
    asked.navigator.webdriver = true;
    mount(asked, application(asked).app, { button: 'top-right', shortcut: false });
    expect(asked.button('Open Gesso devtools').className).toBe('top-right');
    expect(asked.press()).toBe(true);
  });

  it('makes room beside an application that fills the window, and gives it back', () => {
    const win = new FakeWindow();
    const full = application(win);
    full.element.style['maxHeight'] = '2000px';
    const box = application(win, { top: 100, bottom: 300 });
    const devtools = mount(win, full.app);
    mount(win, box.app);

    devtools.open();
    expect(full.element.style['maxHeight']).toBe('calc(100vh - 320px)');
    expect(box.element.style['maxHeight']).toBeUndefined();

    win.button('Dock').dispatch('click');
    expect(full.element.style['maxHeight']).toBe('2000px');
    expect(full.element.style['maxWidth']).toBe('calc(100vw - 480px)');

    // Never so large that the application is gone.
    win.innerWidth = 400;
    win.dispatch('resize');
    expect(full.element.style['maxWidth']).toBe('calc(100vw - 280px)');

    devtools.close();
    expect(full.element.style['maxHeight']).toBe('2000px');
    expect(full.element.style['maxWidth'] ?? '').toBe('');
  });

  it('is dragged by its edge', () => {
    const win = new FakeWindow();
    const { app, element } = application(win);
    mount(win, app).open();
    const edge = win.named('edge')!;
    edge.dispatch('pointerdown', { pointerId: 1, preventDefault: () => {} });
    edge.dispatch('pointermove', { clientX: 0, clientY: 300 });
    expect(element.style['maxHeight']).toBe('calc(100vh - 500px)');
    edge.dispatch('lostpointercapture');
    edge.dispatch('pointermove', { clientX: 0, clientY: 100 });
    expect(element.style['maxHeight']).toBe('calc(100vh - 500px)');
  });

  it('opens again after a reload, and asks until the application can answer', () => {
    vi.useFakeTimers();
    const before = new FakeWindow();
    const first = mount(before, application(before).app);
    first.open();
    before.button('Console').dispatch('click');

    const after = new FakeWindow(before.sessionStorage);
    const { app, element, asked, draw } = application(after);
    app.element = undefined;
    const second = mount(after, app);
    expect(second.opened).toBe(true);
    expect(after.button('Console').className).toBe('active');
    // The render worker drops what it is asked before it has a tree.
    vi.advanceTimersByTime(1_200);
    expect(asked('watchTree').length).toBe(3);
    app.element = element as unknown as HTMLElement;
    draw();
    expect(element.style['maxHeight']).toBe('calc(100vh - 320px)');
    vi.advanceTimersByTime(5_000);
    expect(asked('watchTree').length).toBe(3);

    second.close();
    const again = new FakeWindow(after.sessionStorage);
    expect(mount(again, application(again).app).opened).toBe(false);
  });

  it('picks the node under the pointer, in the application’s own element, without a picker of its own', () => {
    const win = new FakeWindow();
    const { app, element, requests, emit, draw } = application(win);
    mount(win, app).open();
    draw();
    expect(element.listening('pointerup')).toBe(0);

    const pick = win.document.body.all().filter(({ tag }) => tag === 'input')[1]!;
    pick.checked = true;
    pick.dispatch('change');
    emit({ kind: 'hover', report: { id: 'app' } as never });
    element.dispatch('pointerup', { type: 'pointerup', preventDefault: () => {}, stopImmediatePropagation: () => {} });
    expect(requests.at(-1)).toEqual({ kind: 'select', id: 'app' });

    win.press();
    expect(element.listening('pointerup')).toBe(0);
  });

  it('keeps what is typed in it from the page', () => {
    const win = new FakeWindow();
    mount(win, application(win).app).open();
    for (const type of ['keydown', 'paste', 'copy']) {
      const stopPropagation = vi.fn();
      win.named('gesso-devtools-dock')!.dispatch(type, { stopPropagation });
      expect(stopPropagation, type).toHaveBeenCalledOnce();
    }
  });

  it('answers nothing that is posted to the window, until the application connects itself', () => {
    const win = new FakeWindow();
    const { app } = application(win);
    mount(win, app).open();
    const hello = { data: { source: ENVELOPE_SOURCE, to: 'page', message: { type: 'hello' } } };
    expect(win.listening('message')).toBe(0);
    win.dispatch('message', hello);
    expect(win.posted).toEqual([]);

    // Both at once: one application to either panel, under the name it gave.
    connectDevtools(app, { name: 'Counter', window: win as never });
    win.dispatch('message', hello);
    expect(win.posted.at(-1)).toMatchObject({
      to: 'panel',
      message: { type: 'apps', apps: [{ id: 'app-1', name: 'Counter' }] }
    });
  });

  it('shares one panel between the applications of a page, and goes with the last', () => {
    const win = new FakeWindow();
    const [one, two] = [application(win), application(win)];
    const first = mount(win, one.app, { name: 'one' });
    const second = mount(win, two.app, { name: 'two' });
    first.open();
    expect(second.opened).toBe(true);
    expect(win.named('picker')!.children.map(option => option.textContent)).toEqual(['one', 'two']);

    first.dispose();
    first.dispose();
    expect(win.named('gesso-devtools-dock')).toBeDefined();
    second.dispose();
    expect(win.document.body.children).toEqual([]);
    expect(win.listening('keydown')).toBe(0);
    expect(two.element.style['maxHeight'] ?? '').toBe('');
  });
});
