/**
 * The application in the main process, with a fake window opener in
 * place of Electrobun's.
 *
 * The exit criterion for E1.2 is about a native window, and a spec
 * cannot open one. What it can pin is everything the criterion is made
 * of: a second window opened from inside the application, two windows
 * agreeing because they replicate one source, one closing without
 * disturbing the other, and the last one closing being something the
 * application hears about.
 */
import { BehaviorSubject, type Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  channel,
  ChannelReplica,
  nativeResult,
  portHandle,
  type ChannelPort,
  type ServedChannel
} from 'gesso-framework';

import {
  createDesktopApp,
  DesktopWindows,
  standardMenu,
  windowsChannel,
  type MenuItem,
  withWindowRoute,
  type DesktopApp,
  type DesktopAppOptions,
  type DesktopSession,
  type DesktopWindowHandle
} from './desktop';
import type { GessoFrame } from './frames';
import { createElectrobunBridge, windowRoute } from './view';
import { serveChannelsToWindow, type ChannelHost } from './main';
import { showAppearance } from './appearance';
import { followDisplayRate } from './frameRate';
import type { BunFfi } from './awake';

// The native call is `appearance.spec.ts`'s; here it is when, and with what.
vi.mock('./appearance', () => ({ showAppearance: vi.fn(() => null) }));
// As that one is, `frameRate.spec.ts`'s.
vi.mock('./frameRate', () => ({ drawAtDisplayRate: vi.fn(), followDisplayRate: vi.fn(async () => 1) }));

interface CounterView {
  count: number;
}

interface CounterCommands {
  increment: () => void;
}

const Counter = channel<CounterView, CounterCommands>('counter', { count: 0 });

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn++) {
    await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

/**
 * A window, as far as the adapter can tell: a bridge in place of the
 * webview, and a render worker attaching to whatever it asks for.
 */
function fakeWindow(receive: (frame: GessoFrame) => void): {
  send: (frame: GessoFrame) => void;
  close: () => void;
  attach: <View extends object, Commands extends object>(
    token: import('gesso-framework').ChannelToken<View, Commands>
  ) => ChannelReplica<View, Commands>;
  closed: () => boolean;
  onClosed: (listener: () => void) => void;
  onFocused: (listener: () => void) => void;
  /** The person's click on the title bar's close button. */
  closeFromTitleBar: () => void;
  focus: () => void;
  /** The page's router going somewhere, as the shell tells its bridge. */
  goTo: (url: string) => void;
} {
  let closed = false;
  let heard = (): void => {};
  let focused = (): void => {};
  const bridge = createElectrobunBridge({ send: frame => receive(frame) });
  const hub = new MessageChannel();
  bridge.endpoint.postMessage({ type: 'gesso:hub' }, [hub.port2]);
  const handle = portHandle(hub.port1);
  return {
    send: frame => bridge.receive(frame),
    // Electrobun fires a window's `close` whoever closed it.
    close: () => {
      closed = true;
      bridge.dispose();
      heard();
    },
    onClosed: listener => (heard = listener),
    onFocused: listener => (focused = listener),
    closeFromTitleBar: () => {
      closed = true;
      bridge.dispose();
      heard();
    },
    focus: () => focused(),
    goTo: url => bridge.endpoint.routeChanged!(url),
    attach: token => new ChannelReplica(token, handle.open(token.name) as unknown as ChannelPort),
    closed: () => closed
  };
}

/** Stands an application up with N windows, over one shared source. */
function standApp(extra?: (app: DesktopApp, window: DesktopWindowHandle) => ServedChannel[]): {
  app: DesktopApp;
  count: BehaviorSubject<number>;
  windows: ReturnType<typeof fakeWindow>[];
  lastClosed: () => number;
} {
  const count = new BehaviorSubject(0);
  const windows: ReturnType<typeof fakeWindow>[] = [];
  let lastClosed = 0;
  let app!: DesktopApp;
  app = createDesktopApp({
    channels: window => [
      {
        token: Counter,
        source: {
          view: { count },
          commands: { increment: () => count.next(count.value + 1) }
        }
      },
      ...(extra?.(app, window) ?? [])
    ],
    open: receive => {
      const window = fakeWindow(receive);
      windows.push(window);
      return { send: window.send, close: window.close, onClosed: window.onClosed, onFocused: window.onFocused };
    },
    onLastWindowClosed: () => {
      lastClosed++;
    }
  });
  return { app, count, windows, lastClosed: () => lastClosed };
}

describe('createDesktopApp', () => {
  it('serves a window the channels it was given', async () => {
    const { app, windows, count } = standApp();
    app.openWindow();
    const replica = windows[0].attach(Counter);
    await settle();

    expect(replica.view.count.value).toBe(0);
    count.next(7);
    await settle();
    expect(replica.view.count.value).toBe(7);
  });

  it('carries a command from a window back to the source', async () => {
    const { app, windows, count } = standApp();
    app.openWindow();
    const replica = windows[0].attach(Counter);
    await settle();

    replica.send.increment();
    await settle();
    expect(count.value).toBe(1);
  });

  it('makes two windows agree because they replicate one source', async () => {
    const { app, windows } = standApp();
    app.openWindow();
    app.openWindow();
    const first = windows[0].attach(Counter);
    const second = windows[1].attach(Counter);
    await settle();

    first.send.increment();
    await settle();

    expect(first.view.count.value).toBe(1);
    expect(second.view.count.value).toBe(1);
  });

  it('opens a window from inside a window, through the windows channel', async () => {
    const { app, windows } = standApp((application, window) => [windowsChannel(application, window)]);
    app.openWindow();
    const first = windows[0].attach(DesktopWindows);
    await settle();
    expect(first.view.count.value).toBe(1);
    expect(first.view.id.value).toBe(1);

    first.send.open();
    await settle();

    expect(app.windows).toHaveLength(2);
    expect(first.view.count.value).toBe(2);
    const second = windows[1].attach(DesktopWindows);
    await settle();
    expect(second.view.id.value).toBe(2);
  });

  it('lets a page that draws its title bar see to its window, and see what the window is', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('process', { ...process, platform: 'win32' });
    try {
      const calls: string[] = [];
      const heard = new Map<string, (event: unknown) => void>();
      let maximized = false;
      const window = {
        minimize: () => calls.push('minimize'),
        maximize: () => ((maximized = true), calls.push('maximize')),
        unmaximize: () => ((maximized = false), calls.push('unmaximize')),
        isMaximized: () => maximized,
        isFullScreen: () => false,
        on: (name: string, handler: (event: unknown) => void) => heard.set(name, handler)
      };
      const app = createDesktopApp({ channels: [], open: () => ({ send: () => {}, close: () => {}, window }) });
      const handle = app.openWindow();
      const states: object[] = [];
      let done = false;
      handle.state.subscribe({ next: state => states.push(state), complete: () => (done = true) });
      const at = { platform: 'windows', maximized: false, fullScreen: false, focused: true };

      handle.toggleMaximize();
      heard.get('resize')!({});
      heard.get('resize')!({});
      // Asked once it has held still, since a window manager is slow to say.
      expect(states).toEqual([at]);
      vi.advanceTimersByTime(200);
      heard.get('blur')!({});
      heard.get('focus')!({});
      handle.toggleMaximize();
      heard.get('resize')!({});
      vi.advanceTimersByTime(200);
      handle.minimize();
      expect(calls).toEqual(['maximize', 'unmaximize', 'minimize']);
      expect(states).toEqual([
        at,
        { ...at, maximized: true },
        { ...at, maximized: true, focused: false },
        { ...at, maximized: true },
        at
      ]);

      window.isMaximized = () => expect.fail('asked a window that has closed');
      heard.get('resize')!({});
      handle.close();
      expect(done).toBe(true);
      heard.get('resize')!({});
      vi.advanceTimersByTime(200);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('puts one badge on the application, and on a window opened after it once its page has spoken', async () => {
    const set: [number | null, readonly unknown[]][] = [];
    const receive: ((frame: GessoFrame) => void)[] = [];
    let next = 100;
    const app = createDesktopApp({
      channels: [],
      native: {
        perform: async () => nativeResult('ok'),
        setBadge: (count, windows) => {
          set.push([count, windows]);
          return count === 9 ? nativeResult('failed', { error: 'No taskbar.' }) : nativeResult('ok');
        },
        listen: () => () => {}
      },
      open: hear => {
        receive.push(hear);
        return { send: () => {}, close: () => {}, nativeWindow: next++ };
      }
    });
    app.openWindow();
    expect(app.setBadge(3)).toBeNull();
    app.openWindow();
    const alive: GessoFrame = { kind: 'control', name: 'alive', body: 'null' };
    receive[1]!(alive);
    receive[1]!(alive);
    expect(app.setBadge(9)).toBe('No taskbar.');
    expect(set).toEqual([
      [3, [100]],
      [3, [101]],
      [9, [100, 101]]
    ]);
    expect(createDesktopApp({ channels: [], open: () => ({ send: () => {}, close: () => {} }) }).setBadge(1)).toContain(
      '`native`'
    );
  });

  it('leaves the other window running when one closes', async () => {
    const { app, windows, count } = standApp((application, window) => [windowsChannel(application, window)]);
    app.openWindow();
    app.openWindow();
    const first = windows[0].attach(DesktopWindows);
    const secondCounter = windows[1].attach(Counter);
    await settle();

    first.send.closeThis();
    await settle();

    expect(windows[0].closed()).toBe(true);
    expect(windows[1].closed()).toBe(false);
    expect(app.windows.map(window => window.id)).toEqual([2]);

    count.next(3);
    await settle();
    expect(secondCounter.view.count.value).toBe(3);
  });

  it('says when the last window has gone, once', async () => {
    const { app, lastClosed } = standApp();
    const first = app.openWindow();
    const second = app.openWindow();

    first.close();
    expect(lastClosed()).toBe(0);
    second.close();
    expect(lastClosed()).toBe(1);
  });

  it('forgets a window the person closed from its title bar', async () => {
    const { app, windows, count, lastClosed } = standApp((application, window) => [
      windowsChannel(application, window)
    ]);
    app.openWindow();
    app.openWindow();
    const first = windows[0].attach(DesktopWindows);
    windows[1].attach(Counter);
    await settle();
    expect(first.view.count.value).toBe(2);
    expect(count.observed).toBe(true);

    windows[1].closeFromTitleBar();
    await settle();

    expect(app.windows.map(window => window.id)).toEqual([1]);
    expect(first.view.count.value).toBe(1);
    // Nothing is served to the closed window any more.
    expect(count.observed).toBe(false);
    expect(lastClosed()).toBe(0);

    windows[0].closeFromTitleBar();
    expect(lastClosed()).toBe(1);
    expect(app.windows).toHaveLength(0);
  });

  it('hears of a window it closes itself once', () => {
    const { app, lastClosed } = standApp();
    const only = app.openWindow();
    only.close();
    only.close();
    expect(lastClosed()).toBe(1);
  });

  it('gives a window a stable id and never reuses it', () => {
    const { app } = standApp();
    const first = app.openWindow();
    first.close();
    const second = app.openWindow();

    expect(second.id).toBe(2);
  });

  it('refuses to open a window after it has been disposed', () => {
    const { app } = standApp();
    app.openWindow();
    app.dispose();

    expect(() => app.openWindow()).toThrow(/disposed/);
  });

  it('closes every window it still holds when disposed', () => {
    const { app, windows } = standApp();
    app.openWindow();
    app.openWindow();

    app.dispose();

    expect(windows.every(window => window.closed())).toBe(true);
    expect(app.windows).toHaveLength(0);
  });

  it('serves a window whose transport answers before the window is built', async () => {
    // `open` may deliver a frame synchronously, and a handshake
    // dropped because the host did not exist yet is a window that
    // replicates nothing and says nothing about why.
    const count = new BehaviorSubject(4);
    let early: ReturnType<typeof fakeWindow> | undefined;
    const app = createDesktopApp({
      channels: [{ token: Counter, source: { view: { count }, commands: { increment: () => {} } } }],
      open: receive => {
        early = fakeWindow(receive);
        // The frames a window sends the instant it is created.
        early.attach(Counter);
        return { send: early.send, close: early.close };
      }
    });
    const handle = app.openWindow();
    await settle();

    expect(handle.id).toBe(1);
    expect(early).toBeDefined();
  });
});

describe('the shell adaptations a window needs', () => {
  const bridges: Array<ReturnType<typeof createElectrobunBridge>> = [];

  /** What a window does the moment its page runs: attach a channel. */
  function speak(bridge: ReturnType<typeof createElectrobunBridge>): void {
    const hub = new MessageChannel();
    bridge.endpoint.postMessage({ type: 'gesso:hub' }, [hub.port2]);
    portHandle(hub.port1).open(Counter.name);
  }

  it('hands a url from a window to the application, with the window that asked', async () => {
    const opened: Array<{ url: string; id: number }> = [];
    const count = new BehaviorSubject(0);
    let bridge!: ReturnType<typeof createElectrobunBridge>;
    let host!: ChannelHost;
    const app = createDesktopApp({
      channels: [{ token: Counter, source: { view: { count }, commands: { increment: () => {} } } }],
      open: receive => {
        host = { receive } as unknown as ChannelHost;
        bridge = createElectrobunBridge({ send: frame => receive(frame) });
        return { send: () => {}, close: () => {} };
      },
      onOpenUrl: (url, window) => opened.push({ url, id: window.id })
    });
    const handle = app.openWindow();

    bridge.openUrl('https://example.test/docs');

    expect(opened).toEqual([{ url: 'https://example.test/docs', id: handle.id }]);
    expect(host).toBeDefined();
  });

  it('hands a route from a window to the main process, apart from an outbound url', () => {
    const urls: string[] = [];
    const routes: string[] = [];
    let bridge!: ReturnType<typeof createElectrobunBridge>;
    const host = serveChannelsToWindow([], {
      send: frame => bridge.receive(frame),
      onOpenUrl: url => urls.push(url),
      onOpenRoute: url => routes.push(url)
    });
    bridge = createElectrobunBridge({ send: frame => host.receive(frame) });

    bridge.openRoute('/epic/BUD-12?story=BUD-13');
    bridge.openUrl('https://example.test/docs');

    expect(routes).toEqual(['/epic/BUD-12?story=BUD-13']);
    expect(urls).toEqual(['https://example.test/docs']);
    host.dispose();
  });

  it('opens a new window at the route a window asked for, by default', () => {
    const opened: Array<string | null> = [];
    const outbound: string[] = [];
    const views = new Map<number, ReturnType<typeof createElectrobunBridge>>();
    const app = createDesktopApp({
      channels: [],
      open: (receive, handle) => {
        opened.push(handle.route);
        views.set(handle.id, createElectrobunBridge({ send: frame => receive(frame) }));
        return { send: () => {}, close: () => {} };
      },
      onOpenUrl: url => outbound.push(url)
    });
    const first = app.openWindow();

    views.get(first.id)!.openRoute('/epic/BUD-12');

    expect(opened).toEqual([null, '/epic/BUD-12']);
    expect(app.windows.map(window => window.route)).toEqual([null, '/epic/BUD-12']);

    // An outbound url is still the person's browser's, never a window.
    views.get(first.id)!.openUrl('https://example.test/docs');
    expect(outbound).toEqual(['https://example.test/docs']);
    expect(app.windows).toHaveLength(2);
    app.dispose();
  });

  it("hands the route to the application's onOpenRoute instead, with the window that asked", () => {
    const asked: Array<{ url: string; id: number }> = [];
    let bridge!: ReturnType<typeof createElectrobunBridge>;
    const app = createDesktopApp({
      channels: [],
      open: receive => {
        bridge = createElectrobunBridge({ send: frame => receive(frame) });
        return { send: () => {}, close: () => {} };
      },
      onOpenRoute: (url, window) => asked.push({ url, id: window.id })
    });
    const handle = app.openWindow();

    bridge.openRoute('/epic/BUD-12');

    expect(asked).toEqual([{ url: '/epic/BUD-12', id: handle.id }]);
    expect(app.windows).toHaveLength(1);
    app.dispose();
  });

  it("carries the route on the view's url, for the window to start its memory history there", () => {
    const viewUrl = withWindowRoute('views://mainview/index.html', '/epic/BUD-12?story=BUD-13');

    expect(viewUrl).toBe('views://mainview/index.html#gesso-route=%2Fepic%2FBUD-12%3Fstory%3DBUD-13');
    expect(windowRoute(viewUrl.slice(viewUrl.indexOf('#')))).toBe('/epic/BUD-12?story=BUD-13');
    // No route: the url is untouched, and the window starts at its root.
    expect(withWindowRoute('views://mainview/index.html', null)).toBe('views://mainview/index.html');
    expect(windowRoute('')).toBe('/');
  });

  it('waits for the window to speak before telling it the appearance', async () => {
    // A webview's RPC is not listening until its page has loaded, and
    // the window opens well before that. Anything pushed in between is
    // lost, which a native window found and a spec whose transport was
    // live immediately did not.
    const scheme = new BehaviorSubject<'light' | 'dark'>('dark');
    const seen: string[] = [];
    const count = new BehaviorSubject(0);
    let greet!: () => void;
    const app = createDesktopApp({
      channels: [{ token: Counter, source: { view: { count }, commands: { increment: () => {} } } }],
      colorScheme: scheme,
      open: (receive, handle) => {
        const bridge = createElectrobunBridge({
          send: frame => receive(frame),
          onColorScheme: value => seen.push(value)
        });
        // The window is open, but nothing in it is listening yet.
        greet = () => {
          const hub = new MessageChannel();
          bridge.endpoint.postMessage({ type: 'gesso:hub' }, [hub.port2]);
          portHandle(hub.port1).open(Counter.name);
        };
        void handle;
        return { send: frame => bridge.receive(frame), close: () => {} };
      }
    });
    app.openWindow();

    expect(seen).toEqual([]);
    scheme.next('light');
    expect(seen).toEqual([]);

    // The window's first frame is what says it is there. Here it is a
    // channel handshake, which is what a real window sends first.
    greet();
    await settle();
    expect(seen).toEqual(['light']);
  });

  it('tells a window the appearance once it has spoken, and again when it changes', async () => {
    const scheme = new BehaviorSubject<'light' | 'dark'>('dark');
    const seen: string[] = [];
    const count = new BehaviorSubject(0);
    const app = createDesktopApp({
      channels: [{ token: Counter, source: { view: { count }, commands: { increment: () => {} } } }],
      colorScheme: scheme,
      open: receive => {
        const bridge = createElectrobunBridge({
          send: frame => receive(frame),
          onColorScheme: value => seen.push(value)
        });
        bridges.push(bridge);
        return { send: frame => bridge.receive(frame), close: () => {} };
      }
    });
    app.openWindow();
    // Whatever the window's first frame is; a handshake is what a real
    // one sends.
    speak(bridges[bridges.length - 1]);
    await settle();

    expect(seen).toEqual(['dark']);
    scheme.next('light');
    expect(seen).toEqual(['dark', 'light']);
  });

  it('stops telling a window the appearance once it has closed', async () => {
    const scheme = new BehaviorSubject<'light' | 'dark'>('dark');
    const seen: string[] = [];
    const count = new BehaviorSubject(0);
    const app = createDesktopApp({
      channels: [{ token: Counter, source: { view: { count }, commands: { increment: () => {} } } }],
      colorScheme: scheme,
      open: receive => {
        const bridge = createElectrobunBridge({
          send: frame => receive(frame),
          onColorScheme: value => seen.push(value)
        });
        bridges.push(bridge);
        return { send: frame => bridge.receive(frame), close: () => {} };
      }
    });
    const handle = app.openWindow();
    speak(bridges[bridges.length - 1]);
    await settle();
    handle.close();

    scheme.next('light');
    expect(seen).toEqual(['dark']);
  });
});

describe("a window's title bar", () => {
  // Found in Gesso Cut: a page asked for Light sat under a dark title
  // bar whenever macOS was dark, because the frame is AppKit's and
  // nothing told it what the page was asked for.
  const ffi = { dlopen: () => undefined, FFIType: {} } as unknown as BunFfi;
  const drawn = vi.mocked(showAppearance);
  beforeEach(() => {
    drawn.mockReset();
    drawn.mockReturnValue(null);
  });

  /** An application whose windows are each a bridge, with the page's half handed back. */
  function standWindows(
    options: {
      ffi?: BunFfi;
      nativeWindow?: (id: number) => number | bigint | null;
      colorScheme?: Observable<'light' | 'dark'>;
    } = {}
  ) {
    const pages: Array<ReturnType<typeof createElectrobunBridge>> = [];
    const app = createDesktopApp({
      channels: [],
      ffi: options.ffi,
      colorScheme: options.colorScheme,
      open: (receive, handle) => {
        const bridge = createElectrobunBridge({ send: frame => receive(frame) });
        pages.push(bridge);
        return {
          send: frame => bridge.receive(frame),
          close: () => {},
          nativeWindow: options.nativeWindow?.(handle.id)
        };
      }
    });
    /** What the page's shell does when it is asked for an appearance. */
    const ask = (window: number, preference: 'light' | 'dark' | 'auto') =>
      pages[window]!.endpoint.colorSchemePreference!(preference);
    return { app, ask };
  }

  it('is drawn in the appearance its page is asked for, and the system’s for auto', () => {
    const { app, ask } = standWindows({ ffi, nativeWindow: () => 42n });
    app.openWindow();

    ask(0, 'light');
    ask(0, 'dark');
    ask(0, 'auto');

    expect(drawn.mock.calls).toEqual([
      [42n, 'light', ffi],
      [42n, 'dark', ffi],
      [42n, 'auto', ffi]
    ]);
  });

  it('is drawn for auto in what the application tells its page, and follows it', () => {
    // The page follows what `colorScheme` pushes when it is asked for
    // auto (`setPlatformColorScheme`), so the frame does too. The
    // system's would put a light title bar over the template's dark page.
    const scheme = new BehaviorSubject<'light' | 'dark'>('dark');
    const { app, ask } = standWindows({ ffi, nativeWindow: () => 42n, colorScheme: scheme });
    app.openWindow();

    ask(0, 'auto');
    scheme.next('light');
    ask(0, 'dark');
    scheme.next('dark');
    scheme.next('light');

    expect(drawn.mock.calls).toEqual([
      [42n, 'dark', ffi],
      [42n, 'light', ffi],
      [42n, 'dark', ffi]
    ]);
  });

  it('is not drawn again for the appearance it is already in', () => {
    const { app, ask } = standWindows({ ffi, nativeWindow: () => 42n });
    app.openWindow();
    ask(0, 'dark');
    ask(0, 'dark');
    expect(drawn).toHaveBeenCalledTimes(1);
  });

  it('follows its own page, apart from another window’s', () => {
    const { app, ask } = standWindows({ ffi, nativeWindow: id => id * 100 });
    app.openWindow();
    app.openWindow();
    ask(1, 'dark');
    ask(0, 'light');
    expect(drawn.mock.calls).toEqual([
      [200, 'dark', ffi],
      [100, 'light', ffi]
    ]);
  });

  it('is drawn for a page that spoke while its window was being opened', () => {
    let page: ReturnType<typeof createElectrobunBridge> | undefined;
    const app = createDesktopApp({
      channels: [],
      ffi,
      open: receive => {
        page = createElectrobunBridge({ send: frame => receive(frame) });
        page.endpoint.colorSchemePreference!('light');
        return { send: frame => page!.receive(frame), close: () => {}, nativeWindow: 42 };
      }
    });
    app.openWindow();
    expect(drawn.mock.calls).toEqual([[42, 'light', ffi]]);
  });

  it('keeps the system’s without ffi, or without a native window, or before its page has said anything', () => {
    const withoutFfi = standWindows({ nativeWindow: () => 42n });
    withoutFfi.app.openWindow();
    withoutFfi.ask(0, 'dark');

    const withoutWindow = standWindows({ ffi });
    withoutWindow.app.openWindow();
    withoutWindow.ask(0, 'dark');

    standWindows({ ffi, nativeWindow: () => 42n }).app.openWindow();

    expect(drawn).not.toHaveBeenCalled();
  });

  it('says once why it could not be drawn', () => {
    drawn.mockReturnValue('The window is not an NSWindow: Electrobun has changed.');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { app, ask } = standWindows({ ffi, nativeWindow: () => 42n });
    app.openWindow();
    ask(0, 'dark');
    ask(0, 'light');
    expect(warn.mock.calls).toEqual([
      ["A window's title bar keeps the system's appearance: The window is not an NSWindow: Electrobun has changed."]
    ]);
    warn.mockRestore();
  });
});

describe('standardMenu', () => {
  it('gives the window an Edit menu, so the keys for paste, copy, cut, select all and undo reach its text fields', () => {
    const menu = standardMenu('Espalier', [], 'darwin');
    const edit = menu.find(item => 'label' in item && item.label === 'Edit');
    const roles =
      edit !== undefined && 'submenu' in edit
        ? (edit.submenu ?? []).flatMap(item => ('role' in item && item.role !== undefined ? [item.role] : []))
        : [];
    expect(roles).toEqual(expect.arrayContaining(['paste', 'copy', 'cut', 'selectAll', 'undo', 'redo']));
    expect(menu[0]).toMatchObject({ label: 'Espalier' });
  });

  it('puts an application’s own menus between Edit and Window', () => {
    const labels = standardMenu('App', [{ label: 'View', submenu: [] }], 'darwin').map(item =>
      'label' in item ? item.label : ''
    );
    expect(labels).toEqual(['App', 'Edit', 'View', 'Window']);
  });

  it('keeps the Mac’s own items to the Mac: on Windows File ends with Quit, and Window has Minimize', () => {
    const roles = (items: readonly MenuItem[]): string[] =>
      items.flatMap(item => [
        ...('role' in item && item.role !== undefined ? [item.role] : []),
        ...('submenu' in item ? roles(item.submenu ?? []) : [])
      ]);
    const menu = standardMenu('App', [{ label: 'View', submenu: [] }], 'win32');
    expect(menu.map(item => ('label' in item ? item.label : ''))).toEqual(['File', 'Edit', 'View', 'Window']);
    expect(menu[0]).toMatchObject({ submenu: [{ role: 'quit' }] });
    expect(menu.at(-1)).toMatchObject({ submenu: [{ role: 'minimize' }] });
    const mine = roles(menu);
    for (const macs of ['about', 'hide', 'hideOthers', 'showAll', 'pasteAndMatchStyle', 'zoom', 'bringAllToFront'])
      expect(mine).not.toContain(macs);
    expect(mine).toEqual(expect.arrayContaining(['undo', 'redo', 'cut', 'copy', 'paste', 'delete', 'selectAll']));
    expect(roles(standardMenu('App', [], 'darwin'))).toEqual(
      expect.arrayContaining(['about', 'hide', 'pasteAndMatchStyle', 'zoom', 'bringAllToFront'])
    );
  });
});

describe('a window whose page dies', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** An application whose windows' pages can be killed: a killed one hears and says nothing. */
  function stand(options: Partial<DesktopAppOptions> = {}, reloads = true) {
    const loads: (string | null)[] = [];
    const lost: string[] = [];
    const pages: { alive: boolean; bridge: ReturnType<typeof createElectrobunBridge> }[] = [];
    let revive = true;
    let loadPage!: (route: string | null) => void;
    const app = createDesktopApp({
      channels: [],
      colorScheme: new BehaviorSubject('dark' as const),
      onPageLost: (window, { recovery }) => lost.push(`${window.id} ${recovery}`),
      ...options,
      open: (receive, handle) => {
        let page!: (typeof pages)[number];
        const load = (route: string | null): void => {
          loads.push(route);
          const mine = { alive: revive } as (typeof pages)[number];
          mine.bridge = createElectrobunBridge({ send: frame => mine.alive && receive(frame) });
          page = mine;
          pages.push(mine);
          // Its first word, as a page's first channel is.
          mine.bridge.native.listen(() => {});
        };
        loadPage = load;
        load(handle.route);
        return {
          send: frame => page.alive && page.bridge.receive(frame),
          close: () => {},
          ...(reloads ? { reload: load } : {})
        };
      }
    });
    return {
      app,
      loads,
      lost,
      page: () => pages.at(-1)!,
      kill: () => (pages.at(-1)!.alive = false),
      /** WebKit on macOS loads a page that died again itself, at the url it was last given. */
      loadAgain: (route: string | null = '/orders') => loadPage(route),
      /** From here on, no page that is loaded ever runs. */
      breakPages: () => (revive = false)
    };
  }

  it('is given a new one where it was, and told the appearance again', () => {
    const { app, loads, lost, page, kill } = stand();
    const window = app.openWindow({ route: '/orders' });
    vi.advanceTimersByTime(60_000);
    page().bridge.endpoint.routeChanged!('/orders/7');
    expect(window.location).toBe('/orders/7');
    expect(window.route).toBe('/orders');

    kill();
    vi.advanceTimersByTime(13_000);
    expect(lost).toEqual(['1 reload']);
    expect(loads).toEqual(['/orders', '/orders/7']);
    vi.advanceTimersByTime(600_000);
    expect(lost).toHaveLength(1);
    expect(app.windows).toEqual([window]);
  });

  it('is replaced by one at the start when that did not last, and then left', () => {
    const { app, loads, lost, kill, breakPages } = stand();
    app.openWindow({ route: '/crashes' });
    vi.advanceTimersByTime(5_000);
    kill();
    breakPages();
    vi.advanceTimersByTime(45_000);
    expect(lost).toEqual(['1 reload', '1 replace']);
    expect(loads).toEqual(['/crashes', '/crashes', null]);
    // The new window was opened before the old one closed.
    expect(app.windows.map(window => window.id)).toEqual([2]);
  });

  it('is left as it is the third time in a minute', () => {
    const { app, lost, kill } = stand();
    app.openWindow();
    for (let time = 0; time < 4; time++) {
      vi.advanceTimersByTime(5_000);
      kill();
      vi.advanceTimersByTime(12_500);
    }
    expect(lost).toEqual(['1 reload', '1 replace', '2 none']);
    expect(app.windows).toHaveLength(1);
  });

  it('starts over when the losses are far apart', () => {
    const { app, lost, kill } = stand();
    app.openWindow();
    for (let time = 0; time < 3; time++) {
      vi.advanceTimersByTime(120_000);
      kill();
      vi.advanceTimersByTime(13_000);
    }
    expect(lost).toEqual(['1 reload', '1 reload', '1 reload']);
  });

  it.each([
    ['whose transport cannot reload it', {}, false],
    ['when the timeout is 0', { pageTimeoutMs: 0 }, true]
  ])('is left alone %s', (_, options, reloads) => {
    const { app, lost, kill } = stand(options, reloads);
    app.openWindow();
    vi.advanceTimersByTime(5_000);
    kill();
    vi.advanceTimersByTime(60_000);
    expect(lost).toEqual([]);
  });

  it('is taken back to where it was when the webview loads it again by itself', () => {
    const { app, loads, page, loadAgain } = stand();
    app.openWindow({ route: '/orders' });
    page().bridge.endpoint.routeChanged!('/orders/7');
    loadAgain();
    expect(loads).toEqual(['/orders', '/orders', '/orders/7']);
    // And once more: it is where it should be, so nothing is loaded over it.
    loadAgain('/orders/7');
    expect(loads).toHaveLength(4);
  });
});

describe('the windows of a run that crashed', () => {
  function stand(left: readonly (string | null)[]) {
    const kept: (readonly (string | null)[])[] = [];
    const routes: (string | null)[] = [];
    const windows: ReturnType<typeof fakeWindow>[] = [];
    const app = createDesktopApp({
      channels: [],
      session: { windows: left, setWindows: (now: (string | null)[]) => kept.push(now) } as unknown as DesktopSession,
      open: (receive, handle) => {
        routes.push(handle.route);
        const window = fakeWindow(receive);
        windows.push(window);
        return window;
      }
    });
    return { app, kept, routes, windows };
  }

  it('are opened again, each where it was', () => {
    const { app, routes } = stand([null, '/orders/7']);
    expect(app.restoreWindows()).toBe(true);
    expect(routes).toEqual([null, '/orders/7']);
  });

  it('are none after an ordinary quit, and none are opened', () => {
    const { app, routes } = stand([]);
    expect(app.restoreWindows()).toBe(false);
    expect(routes).toEqual([]);
  });

  it('are kept as they open, go somewhere and close', () => {
    const { app, kept, windows } = stand([]);
    app.openWindow();
    app.openWindow({ route: '/a' });
    windows[1]!.goTo('/b');
    windows[0]!.closeFromTitleBar();
    expect(kept).toEqual([[null], [null, '/a'], [null, '/b'], ['/b']]);
  });
});

describe('DesktopApp.show', () => {
  function stand() {
    const shown: number[] = [];
    const windows: ReturnType<typeof fakeWindow>[] = [];
    const app = createDesktopApp({
      channels: [],
      open: (receive, handle) => {
        const window = fakeWindow(receive);
        windows.push(window);
        return { ...window, show: () => shown.push(handle.id) };
      }
    });
    return { app, shown, windows };
  }

  it('brings the window the person used last to the front', () => {
    const { app, shown, windows } = stand();
    app.openWindow();
    app.openWindow();
    app.show();
    windows[0]!.focus();
    app.show();
    expect(shown).toEqual([2, 1]);
  });

  it('opens a window when there is none', () => {
    const { app, shown, windows } = stand();
    app.openWindow();
    windows[0]!.closeFromTitleBar();
    app.show();
    expect(shown).toEqual([]);
    expect(app.windows.map(window => window.id)).toEqual([2]);
  });
});

describe("a window's frame rate", () => {
  const ffi = { dlopen: () => undefined, FFIType: {} } as unknown as BunFfi;
  const followed = vi.mocked(followDisplayRate);
  beforeEach(() => {
    followed.mockReset();
    followed.mockResolvedValue(1);
  });

  function standPages(given?: BunFfi) {
    const pages: Array<ReturnType<typeof createElectrobunBridge>> = [];
    const app = createDesktopApp({
      channels: [],
      ffi: given,
      open: receive => {
        const bridge = createElectrobunBridge({ send: frame => receive(frame) });
        pages.push(bridge);
        return { send: frame => bridge.receive(frame), close: () => {} };
      }
    });
    return { app, speak: (window: number) => pages[window]!.endpoint.colorSchemePreference!('auto') };
  }

  it('is let follow the display when its page first speaks, with nothing asked for', () => {
    const { app, speak } = standPages(ffi);
    app.openWindow();
    // The web view is not there yet.
    expect(followed).not.toHaveBeenCalled();
    speak(0);
    speak(0);
    expect(followed.mock.calls).toEqual([[ffi]]);

    app.openWindow();
    speak(1);
    expect(followed).toHaveBeenCalledTimes(2);
  });

  it('is let go of too in a window opened to replace one whose page died, or restored after a crash', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const app = createDesktopApp({
      channels: [],
      ffi,
      session: { windows: [null, '/orders'], setWindows: () => {} } as unknown as DesktopSession,
      open: receive => {
        // Each page speaks once, and dies.
        const bridge = createElectrobunBridge({ send: frame => receive(frame) });
        queueMicrotask(() => bridge.endpoint.colorSchemePreference!('auto'));
        let alive = true;
        setTimeout(() => (alive = false), 5_000);
        return { send: frame => alive && bridge.receive(frame), close: () => {}, reload: () => {} };
      }
    });
    app.restoreWindows();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(followed).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(50_000);
    expect(app.windows.map(window => window.id)).toEqual([3, 4]);
    expect(followed).toHaveBeenCalledTimes(4);
    app.dispose();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is left alone without ffi', () => {
    const { app, speak } = standPages();
    app.openWindow();
    speak(0);
    expect(followed).not.toHaveBeenCalled();
  });

  it('is said once when it cannot be', async () => {
    followed.mockRejectedValue(new Error('The GTK thread did not come round.'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { app, speak } = standPages(ffi);
    app.openWindow();
    app.openWindow();
    speak(0);
    speak(1);
    await settle();
    expect(warn.mock.calls).toEqual([
      ['Windows may draw at 60 frames a second on a faster display. Error: The GTK thread did not come round.']
    ]);
    warn.mockRestore();
  });
});
