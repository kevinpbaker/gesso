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
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { channel, ChannelReplica, portHandle, type ChannelPort, type ServedChannel } from 'gesso-framework';

import {
  createDesktopApp,
  DesktopWindows,
  standardMenu,
  windowsChannel,
  type MenuItem,
  withWindowRoute,
  type DesktopApp,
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
