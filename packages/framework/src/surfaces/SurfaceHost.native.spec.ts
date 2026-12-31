import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SurfaceBoxUpdate, SurfaceLayerUpdate } from 'gesso-core/internal';

import { SurfaceHost } from './SurfaceHost';
import type { SurfaceCameraMessage, SurfaceOptions, SurfaceShellUpdate } from './SurfaceProtocol';

/**
 * Surfaces shown in scroll boxes of the browser's own (`NativeScroll`), on
 * an element tree with just enough of the DOM: what is in what, its
 * styles, its listeners, and a scroll offset that keeps whole pixels, as
 * WebKit's does. How WebKit moves the box is not for a spec.
 */
class FakeElement {
  readonly style: Record<string, string> & { setProperty(name: string, value: string): void } = {
    setProperty(name: string, value: string): void {
      (this as Record<string, unknown>)[name] = value;
    }
  } as never;
  readonly children: FakeElement[] = [];
  readonly listeners = new Map<string, ((event: object) => void)[]>();
  parentNode: FakeElement | null = null;
  width = 0;
  height = 0;
  draggable = false;
  clientWidth = 400;
  clientHeight = 300;
  scrollWidth = 400;
  scrollHeight = 5000;
  readonly drawn: object[] = [];
  readonly heard: string[] = [];
  private left = 0;
  private top = 0;

  constructor(readonly name: string) {}

  get scrollLeft(): number {
    return this.left;
  }
  set scrollLeft(value: number) {
    this.left = Math.round(value);
  }
  get scrollTop(): number {
    return this.top;
  }
  set scrollTop(value: number) {
    this.top = Math.round(Math.max(0, Math.min(value, this.scrollHeight - this.clientHeight)));
  }
  scrollTo(left: number, top: number): void {
    this.scrollLeft = left;
    this.scrollTop = top;
  }
  get parentElement(): FakeElement | null {
    return this.parentNode;
  }
  get nextSibling(): FakeElement | null {
    const siblings = this.parentNode?.children ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }
  appendChild(child: FakeElement): void {
    this.insertBefore(child, null);
  }
  insertBefore(child: FakeElement, before: FakeElement | null): void {
    child.remove();
    this.children.splice(before === null ? this.children.length : this.children.indexOf(before), 0, child);
    child.parentNode = this;
  }
  replaceWith(other: FakeElement): void {
    this.parentNode?.insertBefore(other, this);
    this.remove();
  }
  remove(): void {
    const siblings = this.parentNode?.children;
    siblings?.splice(siblings.indexOf(this), 1);
    this.parentNode = null;
  }
  setAttribute(): void {}
  addEventListener(type: string, listener: (event: object) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  removeEventListener(type: string, listener: (event: object) => void): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter(each => each !== listener)
    );
  }
  fire(type: string, event: object = {}): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
  dispatchEvent(event: { type: string }): boolean {
    this.heard.push(event.type);
    this.fire(event.type, event);
    return true;
  }
  getBoundingClientRect(): { left: number; top: number } {
    return { left: 0, top: 0 };
  }
  getContext(kind: string): object | null {
    if (this.name !== 'canvas') {
      return null;
    }
    return kind === 'webgl2'
      ? gl
      : new Proxy(
          { drawImage: (bitmap: object) => this.drawn.push(bitmap) },
          { get: (known, name) => (known as Record<PropertyKey, unknown>)[name] ?? (() => {}), set: () => true }
        );
  }
  /** Every element under this one, itself first. */
  all(): FakeElement[] {
    return [this, ...this.children.flatMap(child => child.all())];
  }
}

vi.mock('./parseColor', async original => ({
  ...(await original<object>()),
  // The page's own reading of a colour needs a real canvas.
  parseColor: (css: string) => (css.startsWith('#') ? [1, 1, 1, 1] : [0.5, 0.5, 0.5, 0.5])
}));

/** A WebGL context that counts the frames drawn on it and draws nothing. */
let glFrames = 0;
const gl = new Proxy(
  {},
  {
    get: (_, name) => {
      if (name === 'isContextLost') {
        return () => false;
      }
      if (name === 'viewport') {
        return () => glFrames++;
      }
      return typeof name === 'string' && /^[A-Z_0-9]+$/.test(name) ? 1 : () => ({});
    }
  }
);

class FakeEvent {
  readonly isTrusted: boolean = false;
  constructor(
    readonly type: string,
    init: object
  ) {
    for (const key of ['clientX', 'clientY', 'buttons', 'pointerType'] as const) {
      Object.assign(this, { [key]: (init as Record<string, unknown>)[key] });
    }
  }
}

const LIST: SurfaceBoxUpdate = { id: 'list', x: 10, y: 20, width: 400, height: 300, background: '#ffffff' };
const OPTIONS: SurfaceOptions = {
  gestures: 'camera',
  minScale: 1,
  maxScale: 1,
  dots: null,
  axis: 'y',
  bounds: { width: 400, height: 5000 },
  scrollbars: true
};

describe('SurfaceHost with the browser scrolling its lists', () => {
  let app: FakeElement;
  let page: FakeElement;
  let host: SurfaceHost;
  let posted: SurfaceCameraMessage[];
  let frames: ((time: number) => void)[];
  let win: FakeElement;
  let watch: () => void;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    frames = [];
    glFrames = 0;
    win = new FakeElement('window');
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)',
      maxTouchPoints: 0
    });
    vi.stubGlobal('document', { visibilityState: 'visible', createElement: (name: string) => new FakeElement(name) });
    vi.stubGlobal('getComputedStyle', () => ({ position: 'relative' }));
    vi.stubGlobal('window', Object.assign(win, { devicePixelRatio: 2 }));
    vi.stubGlobal('PointerEvent', FakeEvent);
    vi.stubGlobal('MouseEvent', FakeEvent);
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(heard: () => void) {
          watch = heard;
        }
        observe(): void {}
        disconnect(): void {}
      }
    );
    vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    page = new FakeElement('page');
    app = new FakeElement('app');
    page.appendChild(app);
    posted = [];
    host = new SurfaceHost(page as unknown as HTMLElement, app as unknown as HTMLCanvasElement, message => {
      if (message.type === 'surfaceCamera') {
        posted.push(message);
      }
    });
  });

  afterEach(() => {
    host.dispose();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function frame(): void {
    for (const run of frames.splice(0)) {
      run(performance.now());
    }
  }

  function send(update: Partial<SurfaceShellUpdate>): void {
    host.apply({ surfaces: [], layers: [], drops: [], ...update });
    frame();
  }

  function bitmap(width = 256, height = 256): ImageBitmap {
    return { width, height, close: () => {} } as unknown as ImageBitmap;
  }

  function tile(id: number, y: number, more: Partial<SurfaceLayerUpdate> = {}): SurfaceLayerUpdate {
    return { id, surface: 'list', x: 0, y, width: 256, height: 256, overlay: true, bitmap: bitmap(), ...more };
  }

  function open(
    options: Partial<SurfaceOptions> = {},
    box: Partial<SurfaceBoxUpdate> = {},
    layers = [tile(1, 0)]
  ): void {
    host.command({ kind: 'configure', id: 'list', ...OPTIONS, ...options });
    send({ surfaces: [{ ...LIST, ...box }], layers });
  }

  /** The list's scroll box, where it has one that shows. */
  function box(): FakeElement | null {
    const found = page.all().find(each => each.style['cssText']?.includes('overscroll-behavior') === true);
    const root = page.all().find(each => each.style['cssText']?.includes('pointer-events:auto') === true);
    return found === undefined || root?.style['visibility'] === 'hidden' ? null : found;
  }

  function move(x: number, y: number): void {
    win.fire('pointermove', { clientX: x, clientY: y, buttons: 0, pointerType: 'mouse', isTrusted: true });
  }

  it("shows a list in a scroll box under the app's canvas, its tiles in it, and draws nothing with WebGL as it scrolls", () => {
    open();
    const scroller = box()!;
    expect(scroller).not.toBeNull();
    expect(page.children.indexOf(app)).toBe(0);
    expect(scroller.children[0]!.children.filter(each => each.name === 'canvas')).toHaveLength(1);
    expect(scroller.children[0]!.style['height']).toBe('5000px');
    const before = glFrames;
    for (let y = 100; y <= 1000; y += 100) {
      scroller.scrollTop = y;
      scroller.fire('scroll');
      frame();
    }
    expect(glFrames).toBe(before);
  });

  it('tells the worker where the browser scrolled, and that it leads', () => {
    open();
    const scroller = box()!;
    scroller.scrollTop = 420;
    scroller.fire('scroll');
    frame();
    expect(posted.at(-1)).toMatchObject({ id: 'list', camera: { x: 0, y: -420, scale: 1 }, moving: true, leads: true });
    vi.advanceTimersByTime(200);
    expect(posted.at(-1)).toMatchObject({ camera: { y: -420 }, moving: false });
  });

  it('listens for no wheel on the box, what holds it or the window', () => {
    open();
    for (const element of [win, ...page.all().filter(each => each !== app)]) {
      expect(element.listeners.get('wheel') ?? []).toHaveLength(0);
    }
  });

  it('scrolls the box where the worker sets the camera, and takes no late word of it for a scroll', () => {
    open();
    const scroller = box()!;
    const set = (y: number, seq: number): void =>
      host.command({ kind: 'set', id: 'list', camera: { x: 0, y: -y, scale: 1 }, seq });
    set(398.92, 1);
    frame();
    set(590.56, 2);
    frame();
    set(1018.71, 3);
    frame();
    expect(scroller.scrollTop).toBe(1019);
    posted = [];
    // The browser's other process, still at the write before: a key's smooth scroll stopped there.
    scroller.scrollTop = 591;
    scroller.fire('scroll');
    frame();
    expect(posted.every(message => message.camera.y === -1018.71)).toBe(true);
    // Once the writes rest, the box is put where the last one said.
    vi.advanceTimersByTime(300);
    expect(scroller.scrollTop).toBe(1019);
  });

  it("has the app's canvas let the pointer through over the list alone", () => {
    open();
    move(100, 100);
    expect(app.style['pointerEvents']).toBe('none');
    move(600, 100);
    expect(app.style['pointerEvents']).toBe('');
    move(100, 100);
    // A menu comes over the list, with the pointer at rest.
    send({ covers: [{ x: 50, y: 50, width: 100, height: 100 }] });
    expect(app.style['pointerEvents']).toBe('');
    send({ covers: [] });
    expect(app.style['pointerEvents']).toBe('none');
    // Something to be dragged out: the browser starts a drag from the canvas alone.
    app.draggable = true;
    watch();
    expect(app.style['pointerEvents']).toBe('');
  });

  it('hands the canvas what the box hears of the pointer', () => {
    open();
    move(100, 100);
    const root = page.all().find(each => each.style['cssText']?.includes('pointer-events:auto') === true)!;
    let kept = false;
    for (const type of ['pointermove', 'pointerdown', 'pointerup']) {
      root.fire(type, { clientX: 100, clientY: 100, buttons: 0, pointerType: 'mouse' });
    }
    root.fire('mousedown', { preventDefault: () => (kept = true) });
    expect(app.heard).toEqual(['pointermove', 'pointerdown', 'pointerup', 'mousedown']);
    // Or the press takes the focus from the canvas.
    expect(kept).toBe(true);
  });

  it.each([
    ['whose end hands the wheel on', { chains: true }, {}],
    ['with nothing painted under it', {}, { background: null }],
    ['with a ground that shows what is under it', {}, { background: 'rgba(255, 255, 255, 0.5)' }],
    ['that zooms', { minScale: 0.5, maxScale: 2 }, {}]
  ])('draws a list %s itself', (_, options, more) => {
    open(options, more);
    expect(box()).toBeNull();
    expect(glFrames).toBeGreaterThan(0);
  });

  it('gives no box to a surface with no bounds, a board', () => {
    open({ bounds: null });
    expect(page.all().some(each => each.style['cssText']?.includes('overscroll-behavior') === true)).toBe(false);
  });

  it('draws a list itself while a board is over it, and shows its box again after', () => {
    open();
    host.command({ kind: 'configure', id: 'board', ...OPTIONS, bounds: null, minScale: 0.1, maxScale: 4 });
    send({ surfaces: [{ ...LIST, id: 'board', x: 100, y: 100 }], order: ['list', 'board'] });
    expect(box()).toBeNull();
    send({ gone: ['board'], order: ['list'] });
    expect(box()).not.toBeNull();
  });

  it('keeps a sticky layer in a box as long as its way, and puts the browser to holding it', () => {
    const sticky = { overlay: undefined, stick: { x: null, y: { at: -100, min: 0, max: 700 } } };
    open({}, {}, [tile(1, 0), tile(2, 100, { ...sticky, height: 40 })]);
    const held = page.all().find(each => each.style['position'] === 'sticky')!;
    expect(held.style['top']).toBe('0px');
    expect(held.parentNode!.style['top']).toBe('100px');
    expect(held.parentNode!.style['height']).toBe('740px');
  });

  it('puts a picture on a part of a pixel with a transform: WebKit draws a canvas on whole ones', () => {
    const at = { overlay: undefined, stick: undefined, x: 469.5, y: 20, width: 252, height: 142.5 };
    open({}, {}, [tile(1, 0), tile(2, 0, { ...at, bitmap: bitmap(504, 285) })]);
    const picture = page.all().find(each => each.name === 'canvas' && each.height === 285)!;
    expect([picture.style['width'], picture.style['height'], picture.style['left']]).toEqual(['504px', '285px', '0px']);
    expect(picture.style['transform']).toBe('translate(469.5px, 20px) scale(0.5, 0.5)');
  });

  it('drops the box with the surface', () => {
    open();
    send({ gone: ['list'], drops: [1] });
    expect(page.all().some(each => each.style['cssText']?.includes('overscroll-behavior') === true)).toBe(false);
  });
});
