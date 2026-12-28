import { afterEach, describe, expect, it, vi } from 'vitest';

import { WorkerApp, type WorkerAppOptions } from './WorkerApp';
import type { RuntimeToShellMessage, ShellToRuntimeMessage } from './RenderWorkerProtocol';

/**
 * What the shell costs the main thread per input, and per dragged
 * window edge.
 *
 * All three of the things pinned here are properties of the wiring
 * rather than of a function: a size held back until the worker
 * answers, a layout flush that no longer happens per pointermove, and
 * a hover move that waits a frame but never overtakes the event that
 * superseded it. So these specs reach for the private wiring —
 * `observeResize` and `attachInput` — instead of `mount`, which wants
 * an `OffscreenCanvas`, a real `Worker` and a document to put a canvas
 * in. What is exercised is exactly the code a browser runs; only the
 * DOM and the worker on either side of it are doubles, in the way
 * `SemanticsMirror.spec` and `EditingProxy.spec` double them.
 */
interface Internals {
  renderWorker: unknown;
  observeResize(element: HTMLElement): void;
  attachInput(canvas: HTMLCanvasElement): () => void;
  handleWorkerMessage(event: MessageEvent<RuntimeToShellMessage>): void;
}

type Resize = Extract<ShellToRuntimeMessage, { type: 'resize' }>;

/** A canvas that counts what a layout flush would have cost. */
class FakeCanvas {
  readonly listeners = new Map<string, (event: never) => void>();
  /** How many times anything has asked the DOM where this canvas is. */
  rectReads = 0;
  left = 20;
  top = 10;

  getBoundingClientRect(): DOMRect {
    this.rectReads += 1;
    return { left: this.left, top: this.top, width: 800, height: 600 } as DOMRect;
  }

  addEventListener(type: string, listener: (event: never) => void): void {
    this.listeners.set(type, listener);
  }

  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }

  /** How many times something gave it focus. */
  focused = 0;

  focus(): void {}

  setPointerCapture(): void {}

  dispatch(type: string, event: unknown): void {
    const listener = this.listeners.get(type);
    if (listener === undefined) {
      throw new Error(`nothing is listening for '${type}'`);
    }
    listener(event as never);
  }
}

interface Harness {
  app: WorkerApp;
  internals: Internals;
  canvas: FakeCanvas;
  /** Every message the shell has posted at the render worker. */
  posts: ShellToRuntimeMessage[];
  resizes: () => Resize[];
  /** The ResizeObserver reports a new content box. */
  observe: (width: number, height: number) => void;
  /** The worker says it has applied a size. */
  acknowledge: (width: number, height: number, dpr?: number) => void;
  /** Runs whatever `requestAnimationFrame` callbacks are waiting. */
  frame: () => void;
  /** Fires a listener the shell put on the window. */
  fireWindow: (type: string) => void;
  /** Fires a listener the shell put on the document, as an event aimed at `target`. */
  fireDocument: (type: string, event: Record<string, unknown>) => boolean;
  /** The document's body, to aim an event at the page itself. */
  body: object;
  restore: () => void;
}

function harness(options: Partial<WorkerAppOptions> = {}): Harness {
  const scope = globalThis as Record<string, unknown>;
  const before = {
    window: scope.window,
    document: scope.document,
    requestAnimationFrame: scope.requestAnimationFrame,
    cancelAnimationFrame: scope.cancelAnimationFrame,
    ResizeObserver: scope.ResizeObserver
  };

  const frames = new Map<number, () => void>();
  let nextFrame = 1;
  scope.requestAnimationFrame = (callback: () => void): number => {
    const id = nextFrame;
    nextFrame += 1;
    frames.set(id, callback);
    return id;
  };
  scope.cancelAnimationFrame = (id: number): void => {
    frames.delete(id);
  };

  const windowListeners = new Map<string, (event: object) => void>();
  scope.window = {
    devicePixelRatio: 2,
    addEventListener: (type: string, listener: (event: object) => void) => windowListeners.set(type, listener),
    removeEventListener: (type: string) => windowListeners.delete(type)
  };
  const documentListeners = new Map<string, (event: unknown) => void>();
  const body = {};
  scope.document = {
    visibilityState: 'visible',
    body,
    documentElement: {},
    addEventListener: (type: string, listener: (event: unknown) => void) => documentListeners.set(type, listener),
    removeEventListener: (type: string) => documentListeners.delete(type)
  };

  let notify: ((entries: { contentRect: { width: number; height: number } }[]) => void) | undefined;
  class FakeResizeObserver {
    constructor(callback: (entries: { contentRect: { width: number; height: number } }[]) => void) {
      notify = callback;
    }
    observe(): void {}
    disconnect(): void {}
  }
  scope.ResizeObserver = FakeResizeObserver;

  const posts: ShellToRuntimeMessage[] = [];
  const app = new WorkerApp({ ...options, renderWorker: () => ({}) as unknown as Worker });
  const internals = app as unknown as Internals;
  internals.renderWorker = { postMessage: (message: ShellToRuntimeMessage) => posts.push(message) };
  const canvas = new FakeCanvas();
  canvas.focus = () => {
    canvas.focused += 1;
  };

  return {
    app,
    internals,
    canvas,
    posts,
    resizes: () => posts.filter((message): message is Resize => message.type === 'resize'),
    observe: (width, height) => notify?.([{ contentRect: { width, height } }]),
    acknowledge: (width, height, dpr = 2) => {
      internals.handleWorkerMessage({
        data: { type: 'resized', width, height, dpr }
      } as MessageEvent<RuntimeToShellMessage>);
    },
    frame: () => {
      const waiting = [...frames.values()];
      frames.clear();
      for (const callback of waiting) {
        callback();
      }
    },
    fireDocument: (type, event) => {
      const listener = documentListeners.get(type);
      listener?.(event);
      return listener !== undefined;
    },
    body,
    fireWindow: type => {
      const listener = windowListeners.get(type);
      if (listener === undefined) {
        throw new Error(`the shell is not listening for window '${type}'`);
      }
      listener({ type, target: body });
    },
    restore: () => {
      for (const [key, value] of Object.entries(before)) {
        if (value === undefined) {
          delete scope[key];
        } else {
          scope[key] = value;
        }
      }
    }
  };
}

function pointer(options: { x: number; y: number; buttons?: number; at?: number }): PointerEvent {
  return {
    clientX: options.x,
    clientY: options.y,
    buttons: options.buttons ?? 0,
    pointerId: 1,
    pointerType: 'mouse',
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    timeStamp: options.at ?? 0,
    preventDefault: () => {}
  } as unknown as PointerEvent;
}

function wheel(): WheelEvent {
  return {
    clientX: 100,
    clientY: 100,
    deltaX: 0,
    deltaY: 10,
    deltaMode: 0,
    wheelDeltaY: -120,
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    timeStamp: 5,
    preventDefault: () => {}
  } as unknown as WheelEvent;
}

function key(): KeyboardEvent {
  return {
    key: 'a',
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    timeStamp: 6,
    preventDefault: () => {}
  } as unknown as KeyboardEvent;
}

let active: Harness | undefined;

function setup(options: Partial<WorkerAppOptions> = {}): Harness {
  active = harness(options);
  return active;
}

afterEach(() => {
  active?.restore();
  active = undefined;
});

/**
 * One resize in flight at a time.
 *
 * A resize costs the worker a full layout and a synchronous paint, and
 * a ResizeObserver delivers one per refresh while a window edge is
 * dragged. A worker slower than the display used to accumulate a queue
 * of sizes that were all already wrong, so the lag grew for the length
 * of the drag. What must survive that is the *last* size: it is the
 * one the window ended at, and nothing else in the sequence is visible
 * to anybody.
 */
describe('resize backpressure', () => {
  it('sends one size from a burst, then the latest once the worker answers', () => {
    const shell = setup();
    shell.internals.observeResize({} as HTMLElement);

    shell.observe(100, 100);
    // Three more refreshes' worth of drag, all while the worker is
    // still laying out the first.
    shell.observe(150, 100);
    shell.observe(200, 100);
    shell.observe(260, 100);

    expect(shell.resizes()).toEqual([{ type: 'resize', width: 100, height: 100, dpr: 2 }]);

    shell.acknowledge(100, 100);

    // The newest size, not the next one: the two in between were
    // overwritten rather than queued.
    expect(shell.resizes()).toEqual([
      { type: 'resize', width: 100, height: 100, dpr: 2 },
      { type: 'resize', width: 260, height: 100, dpr: 2 }
    ]);
  });

  it('always ends on the size the drag ended on', () => {
    const shell = setup();
    shell.internals.observeResize({} as HTMLElement);

    // A worker answering at roughly a third of the notification rate,
    // which is the case this exists for.
    let last = { width: 0, height: 0 };
    for (let step = 0; step < 40; step += 1) {
      const size = { width: 400 + step * 7, height: 300 + step };
      last = size;
      shell.observe(size.width, size.height);
      if (step % 3 === 0) {
        const inFlight = shell.resizes().at(-1);
        shell.acknowledge(inFlight?.width ?? 0, inFlight?.height ?? 0);
      }
    }
    // The drag ends, and the worker drains whatever it still owes.
    for (let drain = 0; drain < 4; drain += 1) {
      const inFlight = shell.resizes().at(-1);
      shell.acknowledge(inFlight?.width ?? 0, inFlight?.height ?? 0);
    }

    expect(shell.resizes().at(-1)).toEqual({ type: 'resize', ...last, dpr: 2 });
    // Far fewer layouts than notifications, which is the point.
    expect(shell.resizes().length).toBeLessThan(40);
  });

  it('does not ask for a layout it has already been given', () => {
    const shell = setup();
    shell.internals.observeResize({} as HTMLElement);

    shell.observe(100, 100);
    shell.observe(200, 100);
    shell.acknowledge(100, 100);
    // The drag has stopped, and the observer reports the settled size
    // once more — the size that is now in flight.
    shell.observe(200, 100);
    shell.acknowledge(200, 100);

    expect(shell.resizes()).toEqual([
      { type: 'resize', width: 100, height: 100, dpr: 2 },
      { type: 'resize', width: 200, height: 100, dpr: 2 }
    ]);
  });
});

/**
 * The canvas's position, read once instead of per event.
 *
 * `getBoundingClientRect` forces a synchronous style and layout flush
 * whenever the document is dirty, and `toLocal` ran one for every
 * pointermove, pointerup and wheel.
 */
describe('pointer coordinates', () => {
  it('reads the canvas position once for a run of moves', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);

    for (let step = 0; step < 6; step += 1) {
      shell.canvas.dispatch('pointermove', pointer({ x: 100 + step, y: 200 }));
      shell.frame();
    }

    expect(shell.canvas.rectReads).toBe(1);
    const moves = shell.posts.filter(message => message.type === 'pointerMove');
    expect(moves.at(-1)).toMatchObject({ x: 105 - 20, y: 200 - 10 });
  });

  it('forgets the position when something says the canvas may have moved', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);

    shell.canvas.dispatch('pointermove', pointer({ x: 100, y: 200 }));
    shell.frame();
    expect(shell.canvas.rectReads).toBe(1);

    // An ancestor scrolled; the canvas is somewhere else now.
    shell.canvas.left = 60;
    shell.fireWindow('scroll');
    shell.canvas.dispatch('pointermove', pointer({ x: 100, y: 200 }));
    shell.frame();

    expect(shell.canvas.rectReads).toBe(2);
    expect(shell.posts.filter(message => message.type === 'pointerMove').at(-1)).toMatchObject({ x: 40 });

    // And the window resized, which reflows the page around it.
    shell.fireWindow('resize');
    shell.canvas.dispatch('pointermove', pointer({ x: 100, y: 200 }));
    shell.frame();
    expect(shell.canvas.rectReads).toBe(3);
  });

  it('re-reads on every press, so a gesture starts from the truth', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);

    shell.canvas.dispatch('pointermove', pointer({ x: 100, y: 200 }));
    shell.frame();

    // Something moved the canvas with no event behind it — a CSS
    // transition on an ancestor is the honest case — so the cache is
    // stale and nothing has said so.
    shell.canvas.left = 120;
    shell.canvas.dispatch('pointerdown', pointer({ x: 200, y: 200, buttons: 1 }));

    expect(shell.canvas.rectReads).toBe(2);
    expect(shell.posts.filter(message => message.type === 'pointerDown').at(-1)).toMatchObject({ x: 80 });
  });
});

/**
 * Hover moves coalesced to one a frame, and never left behind the
 * event that superseded them.
 */
describe('text size', () => {
  it("reports the browser's text scale, unless the application keeps its sizes fixed", () => {
    const following = setup();
    following.internals.attachInput(following.canvas as unknown as HTMLCanvasElement);
    expect(following.posts.filter(message => message.type === 'textScale')).toHaveLength(1);
    following.restore();

    const fixed = setup({ textSize: 'fixed' });
    fixed.internals.attachInput(fixed.canvas as unknown as HTMLCanvasElement);
    expect(fixed.posts.filter(message => message.type === 'textScale')).toEqual([]);
  });
});

describe('hover coalescing', () => {
  it('posts the newest hover once a frame and nothing before it', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);

    shell.canvas.dispatch('pointermove', pointer({ x: 100, y: 200, at: 1 }));
    shell.canvas.dispatch('pointermove', pointer({ x: 140, y: 200, at: 2 }));
    shell.canvas.dispatch('pointermove', pointer({ x: 180, y: 240, at: 3 }));

    expect(shell.posts.filter(message => message.type === 'pointerMove')).toEqual([]);

    shell.frame();

    const moves = shell.posts.filter(message => message.type === 'pointerMove');
    expect(moves).toHaveLength(1);
    // The newest event's position and its own timestamp, not the
    // frame's: the latency reading still measures from the input.
    expect(moves[0]).toMatchObject({ x: 160, y: 230, at: performance.timeOrigin + 3 });
  });

  it('forwards every point while a button is down', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);

    // A drag, a text selection, a scrollbar thumb and the touch
    // scroller's fling velocity are all computed from the stream, so
    // thinning it would change behaviour rather than save work.
    shell.canvas.dispatch('pointermove', pointer({ x: 100, y: 200, buttons: 1, at: 1 }));
    shell.canvas.dispatch('pointermove', pointer({ x: 140, y: 200, buttons: 1, at: 2 }));
    shell.canvas.dispatch('pointermove', pointer({ x: 180, y: 200, buttons: 1, at: 3 }));

    expect(shell.posts.filter(message => message.type === 'pointerMove')).toHaveLength(3);
  });

  it('flushes a held hover before the press that supersedes it', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);

    shell.canvas.dispatch('pointermove', pointer({ x: 100, y: 200, at: 1 }));
    shell.canvas.dispatch('pointerdown', pointer({ x: 100, y: 200, buttons: 1, at: 2 }));
    // The frame the hover was waiting for, had it still been waiting.
    shell.frame();

    expect(
      shell.posts
        .filter(message => message.type === 'pointerMove' || message.type === 'pointerDown')
        .map(message => message.type)
    ).toEqual(['pointerMove', 'pointerDown']);
  });

  it('flushes a held hover before a release, a wheel and a key', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    const order = (): string[] =>
      shell.posts
        .filter(
          message =>
            message.type === 'pointerMove' ||
            message.type === 'pointerUp' ||
            message.type === 'wheel' ||
            message.type === 'keyDown'
        )
        .map(message => message.type);

    shell.canvas.dispatch('pointermove', pointer({ x: 100, y: 200, at: 1 }));
    shell.canvas.dispatch('pointerup', pointer({ x: 100, y: 200, at: 2 }));
    shell.canvas.dispatch('pointermove', pointer({ x: 110, y: 200, at: 3 }));
    shell.canvas.dispatch('wheel', wheel());
    shell.canvas.dispatch('pointermove', pointer({ x: 120, y: 200, at: 5 }));
    shell.canvas.dispatch('keydown', key());
    shell.frame();

    expect(order()).toEqual(['pointerMove', 'pointerUp', 'pointerMove', 'wheel', 'pointerMove', 'keyDown']);
  });

  it('drops a held hover when the input is detached', () => {
    const shell = setup();
    const detach = shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);

    shell.canvas.dispatch('pointermove', pointer({ x: 100, y: 200, at: 1 }));
    detach();
    shell.frame();

    // The surface it was measured against has gone; posting it would
    // hover a canvas the shell no longer owns.
    expect(shell.posts.filter(message => message.type === 'pointerMove')).toEqual([]);
  });

  /**
   * Ctrl+S for an app with a Save of its own. The worker would hear
   * the key a message later, after the browser had opened its own
   * "Save page as" dialog, so the shell asks the application's
   * predicate and cancels on the spot.
   */
  it('cancels the browser default for a key the application claims, and forwards it', () => {
    const claimed = (event: KeyboardEvent): boolean => event.ctrlKey && event.key === 's';
    const shell = setup({ interceptKey: claimed });
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    const prevented: string[] = [];
    const press = (name: string, ctrlKey: boolean) =>
      ({ ...key(), key: name, ctrlKey, preventDefault: () => prevented.push(name) }) as unknown as KeyboardEvent;

    shell.canvas.dispatch('keydown', press('s', true));
    shell.canvas.dispatch('keydown', press('s', false));
    shell.canvas.dispatch('keydown', press('p', true));

    expect(prevented).toEqual(['s']);
    expect(shell.posts.filter(message => message.type === 'keyDown')).toHaveLength(3);
  });

  /**
   * Sound is loaded once the app is up, not before it, to keep it off the
   * main thread's first parse. A request that comes before the module has
   * arrived waits for it, and requests keep the order they were sent in.
   */
  it('plays audio requests sent before the sound module arrived, in order', async () => {
    const made: { src: string; volume: number; loads: number }[] = [];
    class FakeAudio {
      src = '';
      volume = 1;
      loads = 0;
      preload = '';
      currentTime = 0;
      duration = Number.NaN;
      paused = true;
      ended = false;
      readyState = 0;
      error = null;
      buffered = { length: 0, start: () => 0, end: () => 0 };
      constructor() {
        made.push(this);
      }
      load(): void {
        this.loads++;
      }
      play(): Promise<void> {
        return Promise.resolve();
      }
      pause(): void {}
      addEventListener(): void {}
      removeEventListener(): void {}
    }
    vi.stubGlobal('Audio', FakeAudio);
    try {
      const shell = setup();
      shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
      const send = (request: unknown): void =>
        shell.internals.handleWorkerMessage({
          data: { type: 'audio', request }
        } as unknown as MessageEvent<RuntimeToShellMessage>);

      send({ type: 'load', src: 'a.mp3', autoplay: false });
      send({ type: 'volume', level: 0.5 });
      // Nothing is made until the module is in hand.
      expect(made).toHaveLength(0);

      await vi.dynamicImportSettled();
      await new Promise(resolve => setTimeout(resolve, 0));

      // The sink's two elements, the playing one first.
      expect(made.length).toBeGreaterThan(0);
      expect([made[0]!.src, made[0]!.loads, made[0]!.volume]).toEqual(['a.mp3', 1, 0.5]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('makes no audio element for a request whose app was disposed while the module loaded', async () => {
    let made = 0;
    vi.stubGlobal(
      'Audio',
      class {
        constructor() {
          made++;
        }
      }
    );
    try {
      const shell = setup();
      shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
      shell.internals.handleWorkerMessage({
        data: { type: 'audio', request: { type: 'play' } }
      } as unknown as MessageEvent<RuntimeToShellMessage>);
      // What `dispose` sets first; the rest of a dispose needs a worker
      // this harness does not fake.
      (shell.app as unknown as { disposed: boolean }).disposed = true;

      await vi.dynamicImportSettled();
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(made).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  /**
   * File support is loaded after mount too, but a picker cannot wait for
   * it: a browser shows one only while the click that asked is fresh,
   * and on a slow connection the module arrived after Chrome had stopped
   * counting the click. The picker is shown in the task the request
   * arrived in, and what follows it waits for the module.
   */
  it('shows a picker as the request arrives, before the file module has loaded', async () => {
    const shell = setup();
    const scope = globalThis as unknown as { window: Record<string, unknown> };
    const shown: unknown[] = [];
    scope.window.showOpenFilePicker = (options: unknown) => {
      shown.push(options);
      return Promise.resolve([{ name: 'notes.txt', getFile: () => Promise.resolve(new File(['hello'], 'notes.txt')) }]);
    };
    shell.internals.handleWorkerMessage({
      data: { type: 'file', id: 7, request: { op: 'open', accept: [], multiple: false } }
    } as unknown as MessageEvent<RuntimeToShellMessage>);

    // Synchronously: nothing has been awaited, the module included.
    expect(shown).toEqual([{ multiple: false }]);

    await vi.dynamicImportSettled();
    await new Promise(resolve => setTimeout(resolve, 0));

    const answer = shell.posts.find(message => message.type === 'fileResult');
    expect(answer).toMatchObject({ id: 7, result: { outcome: 'ok', files: [{ name: 'notes.txt', handle: 1 }] } });
  });

  it('answers a refused picker as denied, though it was refused before the module loaded', async () => {
    const shell = setup();
    const scope = globalThis as unknown as { window: Record<string, unknown> };
    scope.window.showOpenFilePicker = () =>
      Promise.reject(Object.assign(new Error('Must be handling a user gesture'), { name: 'SecurityError' }));
    shell.internals.handleWorkerMessage({
      data: { type: 'file', id: 8, request: { op: 'open', accept: [], multiple: false } }
    } as unknown as MessageEvent<RuntimeToShellMessage>);

    await vi.dynamicImportSettled();
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(shell.posts.find(message => message.type === 'fileResult')).toMatchObject({
      id: 8,
      result: { outcome: 'denied' }
    });
  });

  /**
   * Down in an open menu moved the highlight and scrolled the page under
   * the canvas, because the worker's answer comes too late to cancel the
   * browser's default. The worker says ahead of time which scrolling
   * keys it will use, and the shell cancels those and no others.
   */
  it('cancels the scrolling keys the worker claimed, and leaves the rest to the page', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    const prevented: string[] = [];
    const press = (name: string, ctrlKey = false) =>
      ({
        ...key(),
        key: name,
        ctrlKey,
        preventDefault: () => prevented.push(`${ctrlKey ? 'Ctrl+' : ''}${name}`)
      }) as unknown as KeyboardEvent;
    const claim = (keys: string[]): void =>
      shell.internals.handleWorkerMessage({
        data: { type: 'claimedKeys', keys }
      } as unknown as MessageEvent<RuntimeToShellMessage>);

    // Before the worker has said anything, the page keeps every key.
    shell.canvas.dispatch('keydown', press('ArrowDown'));
    claim(['ArrowDown', ' ']);
    shell.canvas.dispatch('keydown', press('ArrowDown'));
    shell.canvas.dispatch('keydown', press('ArrowUp'));
    shell.canvas.dispatch('keydown', press(' '));
    // With Ctrl it is the browser's shortcut, not a scroll.
    shell.canvas.dispatch('keydown', press('ArrowDown', true));
    claim([]);
    shell.canvas.dispatch('keydown', press('ArrowDown'));

    expect(prevented).toEqual(['ArrowDown', ' ']);
    // Every one still reaches the application.
    expect(shell.posts.filter(message => message.type === 'keyDown')).toHaveLength(6);
  });

  /**
   * The Menu key and Shift+F10 ask the focused node for its menu, in
   * the worker; the browser would open its own for the canvas or the
   * hidden field first, so the shell cancels them on the spot.
   */
  it('cancels the browser default for the Menu key and Shift+F10, and forwards them', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    const prevented: string[] = [];
    const press = (name: string, shiftKey: boolean, ctrlKey = false) =>
      ({
        ...key(),
        key: name,
        shiftKey,
        ctrlKey,
        preventDefault: () => prevented.push(`${shiftKey ? 'Shift+' : ''}${ctrlKey ? 'Ctrl+' : ''}${name}`)
      }) as unknown as KeyboardEvent;

    shell.canvas.dispatch('keydown', press('ContextMenu', false));
    shell.canvas.dispatch('keydown', press('F10', true));
    shell.canvas.dispatch('keydown', press('F10', false));
    shell.canvas.dispatch('keydown', press('F10', true, true));

    expect(prevented).toEqual(['ContextMenu', 'Shift+F10']);
    expect(shell.posts.filter(message => message.type === 'keyDown')).toHaveLength(4);
  });

  /**
   * Ctrl/Cmd+F belongs to the app while it has a find bar and to the
   * browser while it has none, which only the worker knows; it says so
   * as the bar mounts and unmounts.
   */
  it('takes Ctrl/Cmd+F from the browser exactly while the app has a find bar', () => {
    const findBar = (on: boolean): void =>
      shell.internals.handleWorkerMessage({
        data: { type: 'findShortcut', on }
      } as MessageEvent<RuntimeToShellMessage>);
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    let prevented = 0;
    const find = () =>
      ({
        ...key(),
        key: 'f',
        ctrlKey: true,
        metaKey: true,
        preventDefault: () => prevented++
      }) as unknown as KeyboardEvent;

    shell.canvas.dispatch('keydown', find());
    expect(prevented).toBe(0);

    findBar(true);
    shell.canvas.dispatch('keydown', find());
    expect(prevented).toBe(1);

    findBar(false);
    shell.canvas.dispatch('keydown', find());
    expect(prevented).toBe(1);
  });

  it('leaves Ctrl/Cmd+F to the browser when the application says never, find bar or not', () => {
    const shell = setup({ interceptFind: false });
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    shell.internals.handleWorkerMessage({
      data: { type: 'findShortcut', on: true }
    } as MessageEvent<RuntimeToShellMessage>);
    let prevented = 0;
    shell.canvas.dispatch('keydown', {
      ...key(),
      key: 'f',
      ctrlKey: true,
      metaKey: true,
      preventDefault: () => prevented++
    } as unknown as KeyboardEvent);
    expect(prevented).toBe(0);
  });

  /**
   * F10 and a lone Alt for a menu bar. A browser acts on Alt when it is
   * released, so cancelling only the press left the release to open the
   * browser's own menu over the application's.
   */
  it('cancels the browser default for a key release the application claims, too', () => {
    const claimed = (event: KeyboardEvent): boolean => event.key === 'Alt' || event.key === 'F10';
    const shell = setup({ interceptKey: claimed });
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    const prevented: string[] = [];
    const release = (name: string) =>
      ({ ...key(), key: name, preventDefault: () => prevented.push(name) }) as unknown as KeyboardEvent;

    shell.canvas.dispatch('keyup', release('Alt'));
    shell.canvas.dispatch('keyup', release('F10'));
    shell.canvas.dispatch('keyup', release('a'));

    expect(prevented).toEqual(['Alt', 'F10']);
    expect(shell.posts.filter(message => message.type === 'keyUp')).toHaveLength(3);
  });
});

describe('keys pressed on the page', () => {
  it('go to an app that is the page, which takes focus', () => {
    const shell = setup({ pageKeys: true });
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    shell.fireDocument('keydown', { ...key(), key: 'c', target: shell.body });
    shell.frame();
    expect(shell.posts.filter(message => message.type === 'keyDown')).toEqual([expect.objectContaining({ key: 'c' })]);
    expect(shell.canvas.focused).toBe(1);
  });

  it('leave alone a key aimed at something else on the page', () => {
    const shell = setup({ pageKeys: true });
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    shell.fireDocument('keydown', { ...key(), target: { tagName: 'INPUT' } });
    shell.frame();
    expect(shell.posts.filter(message => message.type === 'keyDown')).toEqual([]);
    expect(shell.canvas.focused).toBe(0);
  });

  it('are not the app’s unless it says it is the page', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    expect(shell.fireDocument('keydown', { ...key(), target: shell.body })).toBe(false);
  });

  it('stop being heard when the input is detached', () => {
    const shell = setup({ pageKeys: true });
    const detach = shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    detach();
    expect(shell.fireDocument('keydown', { ...key(), target: shell.body })).toBe(false);
  });
});

/** A browser starts no drag from a press it was told to ignore. */
describe('a press while a field is being typed in', () => {
  it("is kept from taking the field's focus, unless something could be dragged out from under it", () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    Object.assign(shell.app, { proxy: { active: true, dispose: () => {} } });
    let prevented = 0;
    const press = (): void => shell.canvas.dispatch('mousedown', { preventDefault: () => prevented++ });
    press();
    expect(prevented).toBe(1);
    Object.assign(shell.canvas, { draggable: true });
    press();
    expect(prevented).toBe(1);
  });
});

/**
 * A trackpad pinch in WebKit, which sends gesture events where
 * Chromium sends a ctrl-wheel. A web view that magnifies zooms the
 * whole page on them unless the shell keeps them.
 */
describe('a WebKit pinch', () => {
  function gesture(scale: number, prevented: string[], type: string): Event {
    return {
      scale,
      clientX: 120,
      clientY: 110,
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      timeStamp: 7,
      preventDefault: () => prevented.push(type)
    } as unknown as Event;
  }

  function takesWheel(shell: Harness, takes: boolean): void {
    shell.internals.handleWorkerMessage({
      data: {
        type: 'scrollability',
        scrollability: { up: takes, down: takes, left: takes, right: takes },
        scrollsAnything: takes
      }
    } as MessageEvent<RuntimeToShellMessage>);
  }

  it("arrives as the ctrl-wheel Chromium's pinch is, and is kept from the page when the canvas takes it", () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    takesWheel(shell, true);
    const prevented: string[] = [];

    shell.canvas.dispatch('gesturestart', gesture(1, prevented, 'start'));
    shell.canvas.dispatch('gesturechange', gesture(1.5, prevented, 'change'));
    shell.canvas.dispatch('gesturechange', gesture(1.5, prevented, 'still'));
    shell.canvas.dispatch('gesturechange', gesture(0.75, prevented, 'back'));
    shell.canvas.dispatch('gestureend', gesture(0.75, prevented, 'end'));

    const wheels = shell.posts.filter(message => message.type === 'wheel');
    expect(wheels).toHaveLength(2);
    // Spreading the fingers scrolls up, by a hundred times the log of
    // the step, at the pointer in the canvas's own coordinates.
    expect(wheels[0]).toMatchObject({ x: 100, y: 100, deltaX: 0, modifiers: { ctrl: true } });
    expect((wheels[0] as { deltaY: number }).deltaY).toBeCloseTo(-100 * Math.log(1.5), 10);
    expect((wheels[1] as { deltaY: number }).deltaY).toBeCloseTo(-100 * Math.log(0.5), 10);
    // A step that did not move posts nothing, and so prevents nothing.
    expect(prevented).toEqual(['start', 'change', 'back', 'end']);
  });

  it('is left to the page when nothing under the pointer takes a wheel', () => {
    const shell = setup();
    shell.internals.attachInput(shell.canvas as unknown as HTMLCanvasElement);
    takesWheel(shell, false);
    const prevented: string[] = [];

    shell.canvas.dispatch('gesturestart', gesture(1, prevented, 'start'));
    shell.canvas.dispatch('gesturechange', gesture(2, prevented, 'change'));
    shell.canvas.dispatch('gestureend', gesture(2, prevented, 'end'));

    expect(prevented).toEqual([]);
    expect(shell.posts.filter(message => message.type === 'wheel')).toHaveLength(1);
  });
});
