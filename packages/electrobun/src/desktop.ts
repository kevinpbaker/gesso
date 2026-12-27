/**
 * An application in the main process: windows, and the channels each
 * one is served.
 *
 * Nothing here imports Electrobun, and that is not fastidiousness. The
 * SDK is projected into a project by Hutch rather than installed from
 * a registry, so a package in
 * this workspace could not import it even if it wanted to. What the
 * application supplies instead is one function that opens a window,
 * which is the only Electrobun-shaped thing this needs, and which is
 * five lines at the call site:
 *
 *   const app = createDesktopApp({
 *     channels: window => [
 *       { token: Catalogue, source: catalogue },
 *       windowsChannel(app, window)
 *     ],
 *     open: (receive, handle) => {
 *       const rpc = BrowserView.defineRPC<GessoWindowRPC>({
 *         handlers: { requests: {}, messages: { gessoFrame: receive } }
 *       });
 *       const window = new BrowserWindow({
 *         title: 'Notes',
 *         url: withWindowRoute('views://mainview/index.html', handle.route),
 *         rpc
 *       });
 *       return {
 *         send: frame => window.webview.rpc.send.gessoFrame(frame),
 *         close: () => window.close(),
 *         onClosing: closing => window.on('will-close', closing),
 *         onClosed: closed => window.on('close', closed),
 *         onFocused: focused => window.on('focus', focused)
 *       };
 *     }
 *   });
 *   app.openWindow();
 *
 * The arrangement it buys: every
 * window is a replica of the same channels, so two windows agree by
 * construction rather than by synchronisation.
 */
import { channel, type ChannelToken, type ColorSchemePreference, type ServedChannel } from 'gesso-framework';
import { BehaviorSubject, type Observable, type Subscription } from 'rxjs';

import { showAppearance } from './appearance';
import { followDisplayRate } from './frameRate';
import type { BunFfi } from './awake';
import type { GessoFrame } from './frames';
import type { DesktopNative } from './native';
import type { NativeRequest } from 'gesso-framework';
import { serveChannelsToWindow, type ChannelHost } from './main';
import { watchPage, type PageWatch } from './pageWatch';
import type { DesktopSession, RememberSessionOptions } from './session';
import { windowState, type DesktopWindowState, type FramedWindow } from './windowState';

export { withWindowRoute } from './route';
export { keepRunningWhenCovered, type BunFfi } from './awake';
export { askForAttention } from './attention';
export { showAppearance } from './appearance';
export { readSystemColorScheme, systemColorScheme, type SystemColorSchemeOptions } from './systemAppearance';
export { drawAtDisplayRate, followDisplayRate } from './frameRate';
export { keepWebView2Running, webview2Arguments } from './webview2';
export {
  aroundStandardMenu,
  electrobunNative,
  toElectrobunMenu,
  type DesktopNative,
  type ElectrobunMenuItem,
  type ElectrobunNativeOptions,
  type ElectrobunUtils
} from './native';
export { replaceFile } from './replaceFile';
export { showSaveDialog, type RunDialog, type SaveDialogOptions } from './saveDialog';
export { showInFolder, type ShowInFolderOptions } from './showInFolder';
export { showBadge, type BadgeOptions } from './badge';
export { drawnTitleBar, TITLE_BAR_HEIGHT } from './titleBarHeight';
export type { DesktopWindowState, FramedWindow } from './windowState';
export {
  rememberWindows,
  type RememberedWindow,
  type RememberWindowsOptions,
  type WindowDisplay,
  type WindowFrame,
  type WindowMemory,
  type WindowPlace
} from './windowMemory';
export { rememberSession, type DesktopSession, type RememberSessionOptions } from './session';
export {
  desktopTray,
  type DesktopTray,
  type DesktopTrayOptions,
  type ElectrobunTray,
  type ElectrobunTrayItem,
  type TrayMenuItem
} from './tray';
export {
  globalShortcuts,
  type ElectrobunGlobalShortcut,
  type GlobalShortcuts,
  type GlobalShortcutsOptions
} from './globalShortcuts';

/** What the application does with the window it opened. */
export interface DesktopWindowTransport {
  /** Sends one frame to this window, over its own RPC. */
  send: (frame: GessoFrame) => void;
  /** Closes the native window, when the application closes its handle. */
  close: () => void;
  /**
   * Calls `closed` once the native window has closed, however that
   * happened: `closed => window.on('close', closed)`.
   *
   * A person closes a window from its title bar, and this process hears
   * of that only here. Without it the window stays in `windows` and in
   * `windowCount`, its channels go on being served to nobody, and
   * `onLastWindowClosed` never fires.
   */
  onClosed?: (closed: () => void) => void;
  /**
   * Calls `closing` when the person asks for the native window to close,
   * and before it does: `closing => window.on('will-close', closing)`.
   *
   * It is how `DesktopAppOptions.beforeClose` keeps a window open that is
   * closed from its title bar, the taskbar or with the system's own key,
   * by answering on the event Electrobun hands it. `close` above does not
   * come here.
   */
  onClosing?: (closing: (event: unknown) => void) => void;
  /**
   * Calls `focused` whenever the window comes to the front:
   * `focused => window.on('focus', focused)`. It is what sends menu
   * clicks and deep links to the window the person is using, as
   * `setFrontWindow` does by hand.
   */
  onFocused?: (focused: () => void) => void;
  /**
   * Brings the window to the front, for `DesktopApp.show`:
   *
   *   show: () => {
   *     if (window.isMinimized()) window.unminimize();
   *     window.show();
   *   }
   */
  show?: () => void;
  /**
   * The native window, Electrobun's `window.ptr`. A save dialog the
   * window's page asks for stays in front of it, and with `ffi` its title
   * bar is drawn in the appearance its page is asked for. See
   * `DesktopAppOptions.ffi`.
   */
  nativeWindow?: number | bigint | null;
  /**
   * Electrobun's `BrowserWindow` itself, for a page that draws its own
   * title bar: its buttons minimize and maximize the window, and it draws
   * what the window is. See `WindowTitleBar` in `gesso-electrobun/title-bar`.
   */
  window?: FramedWindow;
  /**
   * Loads the window's page again, at `route`:
   *
   *   reload: route => window.webview.loadURL(withWindowRoute('views://mainview/index.html', route))
   *
   * With it, a window whose page has died is given a new one. The page
   * runs in a process of its own, which the system may end for its
   * memory or a fault may; the window then stays up and answers nothing.
   * See `DesktopAppOptions.pageTimeoutMs`.
   */
  reload?: (route: string | null) => void;
}

/** A window this application opened. */
export interface DesktopWindowHandle {
  /** Stable for the life of the window, and never reused. */
  readonly id: number;
  /**
   * The application url the window was asked to open at, or null for
   * wherever the application starts.
   *
   * Set by `openWindow({ route })`, which is what a Cmd-click on an
   * in-app link comes to by default. The window cannot be told it
   * through a frame in time to start there, so `open` puts it on the
   * view's url, with `withWindowRoute`, and the window reads it back
   * with `windowRoute` before its shell starts.
   */
  readonly route: string | null;
  /**
   * The application url the window is at now, as its page last said, or
   * `route` until it has gone anywhere. It is where the window is opened
   * again after a crash.
   */
  readonly location: string | null;
  /**
   * What the window is: maximized, full screen, in use. It follows the
   * window only when its transport has `window`.
   */
  readonly state: Observable<DesktopWindowState>;
  /** Puts the window away. Nothing without the transport's `window`. */
  minimize(): void;
  /** Maximizes the window, or puts it back as it was. Nothing without the transport's `window`. */
  toggleMaximize(): void;
  /**
   * Closes the window and disposes the channels it was served, whatever
   * it holds: `beforeClose` is not asked. `requestClose` asks.
   */
  close(): void;
  /** Closes the window if `DesktopAppOptions.beforeClose` lets it, as the person's own close does. */
  requestClose(): void;
}

/** A window whose page stopped running, and what is being done about it. */
export interface LostPage {
  /**
   *   - `reload`: the page is being loaded again, where it was.
   *   - `replace`: that did not help, or did not last a minute, so the
   *     window is being replaced by one at the application's start.
   *   - `none`: neither did that. The window is left as it is, and what
   *     the person is told is for the application to say.
   */
  readonly recovery: 'reload' | 'replace' | 'none';
}

/** What `openWindow` may be told about the window it opens. */
export interface DesktopWindowOptions {
  /**
   * The application url to open at, `/epic/BUD-12?story=BUD-13`. Carried
   * to `open` as `window.route`; see `DesktopWindowHandle.route`.
   */
  readonly route?: string;
}

export interface DesktopAppOptions {
  /**
   * The channels each window is served.
   *
   * A function when a window needs a channel of its own, which is what
   * `windowsChannel` uses to give a window a way to close itself. It
   * is called once per window, and the observables it returns are
   * ordinarily the same ones every time: `provide` keeps a separate
   * record of what each client has seen, so sharing a source between
   * windows is what makes them agree.
   */
  channels: readonly ServedChannel[] | ((window: DesktopWindowHandle) => readonly ServedChannel[]);
  /**
   * Opens a native window.
   *
   * `receive` is what the window's frames must be fed into: wire it to
   * the RPC message the window sends frames on, before the window
   * opens, or the first handshake is lost.
   *
   * `window.route` is the application url the window should start at,
   * or null. Put it on the view's url with `withWindowRoute`, and read
   * it in the window with `windowRoute`; an `open` that ignores it
   * opens every window at the application's start, as before.
   */
  open: (receive: (frame: GessoFrame) => void, window: DesktopWindowHandle) => DesktopWindowTransport;
  /**
   * A url a window asked to have opened outside itself, with the
   * window that asked. `Utils.openExternal(url)` is what an Electrobun
   * application passes here.
   */
  onOpenUrl?: (url: string, window: DesktopWindowHandle) => void;
  /**
   * One of the application's own urls a window asked to have opened
   * somewhere new (a Cmd-click or a Ctrl-click on an in-app link), with
   * the window that asked.
   *
   * Defaults to `app.openWindow({ route: url })`: a new window of this
   * application, at that route, which is what a new tab is in an
   * application whose windows have none. An outbound url never comes
   * here; it is `onOpenUrl`'s, and goes to the person's browser.
   */
  onOpenRoute?: (url: string, window: DesktopWindowHandle) => void;
  /**
   * The appearance the platform is in, pushed to every window as it
   * changes and to a new window as it opens.
   *
   * The application supplies it because Electrobun does not: its SDK
   * has no appearance API at all, and the webview's own
   * `prefers-color-scheme` is wrong on WebKitGTK, which follows the GTK
   * theme rather than the desktop's setting. `systemColorScheme()` reads
   * the desktop's setting on Linux, macOS and Windows and follows it; an
   * application setting is a perfectly good source too.
   */
  colorScheme?: Observable<'light' | 'dark'>;
  /**
   * The `bun:ffi` module, for what Electrobun has no option for: letting
   * each window draw at its display's own rate, on macOS and Linux, and
   * drawing its title bar in the appearance its page is asked for, on
   * macOS.
   *
   * WebKit holds a page near 60 frames a second on any display. Given
   * this, every window is let go of that as its page first speaks
   * (`followDisplayRate`), and there is nothing to turn on.
   *
   * The page draws itself in the appearance its shell is asked for
   * (`createApp({ colorScheme })`, `ShellService.preferColorScheme`), and
   * says so to this process; the frame around it is AppKit's, and keeps
   * the system's unless it is told. Given this and each window's
   * `nativeWindow`, the frame follows the page: Light or Dark, and for
   * `auto` what `colorScheme` last said, which is what the page follows
   * too (the system's without it). A window whose page has said nothing
   * keeps the system's. See `showAppearance`.
   *
   *   import * as ffi from 'bun:ffi';
   *   createDesktopApp({ ffi, open: … ({ send, close, nativeWindow: window.ptr }) });
   *
   * Passed in because this package does not import `bun:ffi`, which is
   * not every runtime's.
   */
  ffi?: BunFfi;
  /**
   * Called when the last window closes, by its title bar too when the
   * transport has `onClosed`. A desktop application usually
   * stops here; one with a tray or a menu bar does not, which is why
   * this is a callback rather than an exit. For such a one Electrobun has
   * to be told as well, or it quits by itself:
   * `runtime: { exitOnLastWindowClosed: false }` in `electrobun.config.ts`.
   */
  onLastWindowClosed?: () => void;
  /**
   * Whether a window may close, asked before it does, so that one with
   * unsaved work can stay. True lets it, false keeps it open, and with a
   * promise it stays open until there is an answer:
   *
   *   beforeClose: () => (unsaved.value ? askToSave() : true)
   *
   * It is asked when the person closes the window from its title bar
   * (which takes the transport's `onClosing`), when its page asks for the
   * same (`closeThis`, `requestClose`), and, for each window in turn, when
   * the application quits (which takes `events`). `reason` says which. A
   * window is asked once at a time: closing it again while there is a
   * question open asks nothing. A quit closes no window until every one
   * has agreed.
   *
   * `DesktopWindowHandle.close` and `dispose` do not ask. Nor does a
   * system that ends the application itself, as one shutting down may; keep a
   * draft with `rememberSession` for that. One that throws, or whose
   * promise rejects, keeps the window open and is reported on the console.
   *
   * Return a plain `true` when there is nothing to ask. A promise has the
   * quit refused and asked for again once it is answered, and a restart
   * into an update (`keepUpToDate`) that was refused comes back as a quit:
   * the update is offered again at the next launch.
   */
  beforeClose?: (window: DesktopWindowHandle, reason: 'close' | 'quit') => boolean | Promise<boolean>;
  /**
   * `Electrobun.events`, whose `before-quit` is how `beforeClose` hears of
   * a quit: from the menu, the Dock, `Utils.quit` or `process.exit`.
   */
  events?: RememberSessionOptions['events'];
  /**
   * Quits the application, once the windows a quit had to wait for have
   * agreed. Default `process.exit(0)`, which Electrobun makes its own quit.
   */
  quit?: () => void;
  /**
   * Answers each window's `NativeService` with the operating system's
   * own: `electrobunNative({ Utils, ApplicationMenu, ContextMenu, events:
   * Electrobun.events, readFile, writeFile, ffi })`. Without it every window's native
   * requests are answered `unsupported`, and a page falls back to
   * drawing what it can itself.
   *
   * A menu item chosen goes to the front window (`setFrontWindow`); a
   * deep link too, or, with no window open, to the next window that
   * opens, unless `onDeepLink` takes it.
   */
  native?: DesktopNative;
  /**
   * A url the operating system opened the application at, before any
   * window hears of it. Return true to say it was handled here; false
   * hands it to the front window's `NativeService.deepLinks`. Opening a
   * window for it when none is open is a decision this leaves to the
   * application: `app.openWindow()` here, then return false.
   */
  onDeepLink?: (url: string) => boolean;
  /**
   * How long a window's page may go without answering before it is taken
   * to have died and is loaded again, for a window whose transport has
   * `reload`. Default 10 seconds; 0 never.
   *
   * What the window shows comes back by itself, because the application
   * layer is in this process and the new page replicates it again. What
   * only the page held does not: a scroll offset, text not yet sent to a
   * channel. A page whose main thread is stuck counts as dead, so a
   * breakpoint in `view/main.ts`, or an `alert()`, is one too; one in a
   * component is not, since components run in a worker.
   */
  pageTimeoutMs?: number;
  /**
   * A window's page died, and what is being done about it. Nothing has to
   * be done here; it is for a log, or for telling the person when
   * `recovery` is `none`.
   */
  onPageLost?: (window: DesktopWindowHandle, page: LostPage) => void;
  /**
   * Keeps which windows are open and where, for `restoreWindows` after a
   * crash of the whole application: `rememberSession({ … })`.
   */
  session?: DesktopSession;
  /** Overrides the frame size messages are split at. Only a test should need to. */
  chunkBytes?: number;
}

export interface DesktopApp {
  /**
   * Opens a window, serves it every channel, and returns its handle;
   * at `options.route` when one is given.
   */
  openWindow(options?: DesktopWindowOptions): DesktopWindowHandle;
  /**
   * Opens the windows the last run had open, each where it was, if that
   * run crashed and `session` kept them. False when it opened none, as
   * after an ordinary quit:
   *
   *   if (!app.restoreWindows()) app.openWindow();
   */
  restoreWindows(): boolean;
  /** The windows open now, in the order they were opened. */
  readonly windows: readonly DesktopWindowHandle[];
  /** How many windows are open, as something a channel can publish. */
  readonly windowCount: Observable<number>;
  /**
   * Says which window the person is using, for the menu clicks and deep
   * links `native` reports. A window whose transport has `onFocused`
   * says so itself. Until one is said to be, the window opened last is
   * in front.
   */
  setFrontWindow(window: DesktopWindowHandle): void;
  /**
   * Brings the application to the person: the window they used last comes
   * to the front, by its transport's `show`, or one is opened when there
   * is none. It is what a tray's Open, a global shortcut and a click on
   * the Dock icon (`Electrobun.events.on('reopen', () => app.show())`)
   * come to.
   */
  show(): void;
  /**
   * Puts a count on the application's icon, in the Dock or the taskbar,
   * and on every window opened after it; 0 or null takes it off. It is
   * what a screen's `NativeService.setBadge` comes to, and needs the
   * same `native`:
   *
   *   unread.subscribe(count => app.setBadge(count));
   *
   * @returns null once the system was told, else why it was not. See `showBadge`.
   */
  setBadge(count: number | null): string | null;
  /** Closes every window and stops serving. */
  dispose(): void;
}

const PAGE_TIMEOUT_MS = 10_000;
/** How long a page that was loaded again has to answer: a webview starting on a busy computer takes a while. */
const RELOAD_MS = 30_000;
/** Losses further apart than this are each the first. */
const LOSSES_MS = 60_000;

/** Refuses what an Electrobun event is about to do. It has to be before the handler returns. */
function refuse(event: unknown): void {
  (event as { response?: { allow: boolean } }).response = { allow: false };
}

function exit(): void {
  (globalThis as { process?: { exit(code: number): void } }).process?.exit(0);
}

export function createDesktopApp(options: DesktopAppOptions): DesktopApp {
  interface Entry {
    handle: DesktopWindowHandle;
    transport: DesktopWindowTransport;
    host: ChannelHost;
    watch?: PageWatch;
    /** Stops following what the window is. */
    unfollow?: () => void;
  }
  const entries = new Map<number, Entry>();
  /** One appearance subscription per window, ended when it closes. */
  const subscriptions = new Map<number, Subscription>();
  const order: DesktopWindowHandle[] = [];
  const count = new BehaviorSubject(0);
  let nextId = 1;
  let disposed = false;
  /** The window menu clicks and deep links go to: the one in front, else the newest. */
  let front: number | null = null;
  /**
   * When each page a window has had was lost. A window opened to replace
   * another goes on with its list, so the two together stop trying.
   */
  let carried: number[] | null = null;
  /** The count on the application's icon. */
  let badge: number | null = null;
  const nativeWindows = (): (number | bigint)[] =>
    [...entries.values()].flatMap(entry => entry.transport.nativeWindow || []);
  /** Whether it has been said that windows could not be let follow their display. */
  let rateWarned = false;
  /** Deep links that arrived with no window able to take them. */
  const heldLinks: string[] = [];
  const frontEntry = (): Entry | undefined => {
    const id = front !== null && entries.has(front) ? front : order.at(-1)?.id;
    return id === undefined ? undefined : entries.get(id);
  };
  const flushLinks = (): void => {
    while (heldLinks.length > 0) {
      const entry = frontEntry();
      if (entry === undefined || !entry.host.sendNativeEvent({ type: 'deepLink', url: heldLinks[0]! })) {
        return;
      }
      heldLinks.shift();
    }
  };
  const stopNative = options.native?.listen(event => {
    if (event.type === 'deepLink') {
      if (options.onDeepLink?.(event.url) === true) {
        return;
      }
      heldLinks.push(event.url);
      flushLinks();
      return;
    }
    frontEntry()?.host.sendNativeEvent(event);
  });

  const noteWindows = (): void => options.session?.setWindows(order.map(window => window.location));

  /** The first loss reloads the page, a second within the minute replaces the window, and a third is left. */
  const recover = (id: number, losses: number[]): void => {
    const entry = entries.get(id);
    if (entry === undefined) {
      return;
    }
    const now = Date.now();
    losses.splice(0, losses.length, ...losses.filter(at => now - at < LOSSES_MS), now);
    const recovery = losses.length === 1 ? 'reload' : losses.length === 2 ? 'replace' : 'none';
    console.warn(`The page of window ${id} stopped running. Recovery: ${recovery}.`);
    options.onPageLost?.(entry.handle, { recovery });
    if (recovery === 'reload') {
      entry.watch?.restarted(RELOAD_MS);
      entry.transport.reload?.(entry.handle.location);
    } else if (recovery === 'replace') {
      // Opened before the other closes: closing the only window can end
      // the application.
      carried = losses;
      app.openWindow();
      forget(id, true);
    } else {
      entry.watch?.stop();
    }
  };

  /** The question each window has open, which whatever else would close it waits for too. */
  const asking = new Map<number, Promise<boolean>>();
  const mayClose = (window: DesktopWindowHandle, reason: 'close' | 'quit'): boolean | Promise<boolean> => {
    const open = asking.get(window.id);
    if (open !== undefined) {
      return open;
    }
    const failed = (error: unknown): false => {
      console.error(`Window ${window.id} stays open, because asking whether it may close failed:`, error);
      return false;
    };
    try {
      const answer = options.beforeClose?.(window, reason) ?? true;
      if (typeof answer === 'boolean') {
        return answer;
      }
      const asked = answer.catch(failed).finally(() => asking.delete(window.id));
      asking.set(window.id, asked);
      return asked;
    } catch (error) {
      return failed(error);
    }
  };
  /** Whether the window may close now. One that has to be asked first closes by itself once it agrees. */
  const closesNow = (window: DesktopWindowHandle): boolean => {
    const answer = mayClose(window, 'close');
    if (typeof answer !== 'boolean') {
      void answer.then(yes => {
        if (yes) forget(window.id, true);
      });
      return false;
    }
    return answer;
  };

  /** A quit is waiting for its windows, or has their word. */
  let quitting: 'asking' | 'agreed' | null = null;
  /** Whether the application may quit now. One that has to ask first quits by itself once they all agree. */
  const quitsNow = (): boolean => {
    if (quitting !== null) {
      return quitting === 'agreed';
    }
    const agreed = new Set<number>();
    const next = (): DesktopWindowHandle | undefined => order.find(window => !agreed.has(window.id));
    for (let window = next(); window !== undefined; window = next()) {
      const answer = mayClose(window, 'quit');
      if (typeof answer !== 'boolean') {
        quitting = 'asking';
        void quitAfter(window, answer, agreed, next);
        return false;
      }
      if (!answer) {
        return false;
      }
      agreed.add(window.id);
    }
    return true;
  };
  const quitAfter = async (
    asked: DesktopWindowHandle,
    answer: Promise<boolean>,
    agreed: Set<number>,
    next: () => DesktopWindowHandle | undefined
  ): Promise<void> => {
    let yes = await answer;
    agreed.add(asked.id);
    for (let window = next(); yes && window !== undefined; window = next()) {
      yes = await mayClose(window, 'quit');
      agreed.add(window.id);
    }
    quitting = null;
    if (!yes || disposed) {
      return;
    }
    // Asked for again rather than let through: the first was refused, which is all it could be told in time.
    quitting = 'agreed';
    try {
      (options.quit ?? exit)();
    } finally {
      quitting = null;
    }
  };
  if (options.beforeClose !== undefined) {
    if (options.events === undefined) {
      console.warn('Quitting closes windows without asking `beforeClose`: give createDesktopApp `events` too.');
    }
    options.events?.on('before-quit', event => {
      if (!disposed && !quitsNow()) refuse(event);
    });
  }
  /** Whether it has been said that a window closes from its title bar unasked. */
  let unaskedWarned = false;

  const forget = (id: number, closeNative: boolean): void => {
    const entry = entries.get(id);
    if (entry === undefined) {
      return;
    }
    entries.delete(id);
    subscriptions.get(id)?.unsubscribe();
    subscriptions.delete(id);
    const at = order.indexOf(entry.handle);
    if (at >= 0) {
      order.splice(at, 1);
    }
    entry.watch?.stop();
    entry.unfollow?.();
    entry.host.dispose();
    if (closeNative) {
      entry.transport.close();
    }
    count.next(order.length);
    noteWindows();
    if (order.length === 0 && !disposed) {
      options.onLastWindowClosed?.();
    }
  };

  const app: DesktopApp = {
    openWindow(windowOptions: DesktopWindowOptions = {}): DesktopWindowHandle {
      if (disposed) {
        throw new Error('This desktop application has been disposed; it cannot open a window.');
      }
      const id = nextId++;
      const route = windowOptions.route ?? null;
      const losses = carried ?? [];
      carried = null;
      let location = route;
      /** Where its page was last told to start. */
      let loaded = route;
      const following = windowState();
      const handle: DesktopWindowHandle = {
        id,
        route,
        get location() {
          return location;
        },
        state: following.state,
        minimize: () => void transport?.window?.minimize(),
        toggleMaximize: () => {
          const window = transport?.window;
          if (window?.isMaximized()) window.unmaximize();
          else window?.maximize();
        },
        close: () => forget(id, true),
        requestClose: () => {
          if (entries.has(id) && closesNow(handle)) forget(id, true);
        }
      };

      // The host exists before the window does, because `open` may
      // deliver a frame synchronously and a window whose first
      // handshake was dropped never replicates anything.
      let transport: DesktopWindowTransport | undefined;
      let watch: PageWatch | undefined;
      /** What the page last asked for, and what its frame was last drawn in. */
      let preferred: ColorSchemePreference | undefined;
      let drawn: ColorSchemePreference | undefined;
      let warned = false;
      /** The appearance last pushed from `colorScheme`, which a page's `auto` follows. */
      let latest: 'light' | 'dark' | undefined;
      const drawFrame = (): void => {
        const native = transport?.nativeWindow;
        // A page asked for `auto` is in what this process tells it, so
        // its frame is too. Only without `colorScheme` is it the system's.
        const look = preferred === 'auto' ? (latest ?? 'auto') : preferred;
        if (
          options.ffi === undefined ||
          look === undefined ||
          look === drawn ||
          native === undefined ||
          native === null
        ) {
          return;
        }
        drawn = look;
        const why = showAppearance(native, look, options.ffi);
        if (why !== null && !warned) {
          warned = true;
          console.warn(`A window's title bar keeps the system's appearance: ${why}`);
        }
      };
      const drawAtFullRate = (): void => {
        if (options.ffi === undefined) return;
        followDisplayRate(options.ffi).catch((error: unknown) => {
          if (rateWarned) return;
          rateWarned = true;
          console.warn(`Windows may draw at 60 frames a second on a faster display. ${String(error)}`);
        });
      };
      const host = serveChannelsToWindow(
        typeof options.channels === 'function' ? options.channels(handle) : options.channels,
        {
          send: frame => transport?.send(frame),
          chunkBytes: options.chunkBytes,
          onOpenUrl: url => options.onOpenUrl?.(url, handle),
          onOpenRoute: url => {
            if (options.onOpenRoute !== undefined) {
              options.onOpenRoute(url, handle);
            } else if (!disposed) {
              app.openWindow({ route: url });
            }
          },
          onColorSchemePreference: preference => {
            preferred = preference;
            drawFrame();
          },
          onRoute: url => {
            location = url;
            noteWindows();
          },
          onAlive: page => watch?.alive(page),
          onReload: () => {
            // It has none of what the page before it was told.
            if (latest !== undefined) {
              host.setColorScheme(latest);
            }
            // Not this process's doing: WebKit on macOS loads a page that
            // died again by itself, at the url it was first given.
            if (loaded !== location) {
              loaded = location;
              transport?.reload?.(location);
            }
          },
          ...(options.native === undefined
            ? {}
            : {
                onNative: async (request: NativeRequest) => {
                  const native = options.native!;
                  // The application's icon, not this window's.
                  if (request.op === 'badge' && native.setBadge !== undefined) {
                    badge = request.count;
                    return native.setBadge(badge, nativeWindows());
                  }
                  return native.perform(request, transport?.nativeWindow);
                }
              }),
          // A window that can now hear the platform takes any deep link kept for it.
          onNativeReady: flushLinks
        }
      );
      entries.set(id, { handle, transport: { send: () => {}, close: () => {} }, host });
      order.push(handle);

      // Anything pushed before the window has spoken is lost: a
      // webview's RPC is not listening until its page has loaded, and
      // the window opens well before that. Channels do not notice,
      // because a channel starts with the window asking. The
      // appearance is the one thing this side sends first, so it waits
      // for the window's first frame, whatever that frame is. A native
      // window found this; a spec with a transport that was live
      // immediately could not.
      let greeted = false;
      transport = options.open(frame => {
        if (!greeted) {
          greeted = true;
          // Its web view exists by now, which it did not when the window was made.
          drawAtFullRate();
          if (latest !== undefined) {
            host.setColorScheme(latest);
          }
          // And its place in the taskbar, where the badge is each window's own.
          if (badge !== null && transport?.nativeWindow) {
            options.native?.setBadge?.(badge, [transport.nativeWindow]);
          }
        }
        host.receive(frame);
      }, handle);
      const limitMs = options.pageTimeoutMs ?? PAGE_TIMEOUT_MS;
      if (transport.reload !== undefined && limitMs > 0) {
        const ask = (): void => {
          if (greeted) {
            host.ping();
          }
        };
        watch = watchPage({
          ask,
          lost: () => {
            loaded = location;
            recover(id, losses);
          },
          limitMs
        });
      }
      if (transport.window !== undefined) {
        following.follow(transport.window);
      }
      entries.set(id, { handle, transport, host, watch, unfollow: following.stop });
      // Closing it from here ends at the same event, by when it is
      // already forgotten.
      transport.onClosed?.(() => forget(id, false));
      if (options.beforeClose !== undefined && transport.onClosing === undefined && !unaskedWarned) {
        unaskedWarned = true;
        console.warn('A title bar closes its window without asking `beforeClose`: return `onClosing` from `open` too.');
      }
      transport.onClosing?.(event => {
        if (entries.has(id) && !closesNow(handle)) refuse(event);
      });
      transport.onFocused?.(() => {
        if (entries.has(id)) {
          front = id;
          watch?.shown();
        }
      });
      // A page that spoke while `open` was still running.
      drawFrame();
      const appearance = options.colorScheme?.subscribe(scheme => {
        latest = scheme;
        if (greeted) {
          host.setColorScheme(scheme);
        }
        drawFrame();
      });
      if (appearance !== undefined) {
        subscriptions.set(id, appearance);
      }
      count.next(order.length);
      noteWindows();
      return handle;
    },
    restoreWindows(): boolean {
      const routes = options.session?.windows ?? [];
      for (const route of routes) {
        app.openWindow(route === null ? {} : { route });
      }
      return routes.length > 0;
    },
    setFrontWindow(window: DesktopWindowHandle): void {
      front = window.id;
    },
    show(): void {
      const entry = frontEntry();
      if (entry === undefined) {
        app.openWindow();
      } else {
        entry.transport.show?.();
      }
    },
    setBadge(count): string | null {
      const set = options.native?.setBadge;
      if (set === undefined) {
        return 'A badge needs `native`: pass electrobunNative to createDesktopApp.';
      }
      badge = count;
      return set(count, nativeWindows()).error;
    },
    get windows(): readonly DesktopWindowHandle[] {
      return [...order];
    },
    windowCount: count.asObservable(),
    dispose(): void {
      disposed = true;
      stopNative?.();
      for (const id of new Set(entries.keys())) {
        forget(id, true);
      }
      count.complete();
    }
  };

  return app;
}

/** What a window can see and do about the windows of its application. */
export interface DesktopWindowsView {
  /** How many windows this application has open. */
  count: number;
  /** Which one this is, so a screen can say "window 2 of 3" without asking. */
  id: number;
  /** What this window is, for a page that draws its title bar; see `DesktopWindowHandle.state`. */
  window: DesktopWindowState;
}

export interface DesktopWindowsCommands {
  open: () => void;
  /** Closes this window, if `DesktopAppOptions.beforeClose` lets it. */
  closeThis: () => void;
  minimizeThis: () => void;
  /** Maximizes this window, or puts it back as it was. */
  toggleMaximizeThis: () => void;
}

/**
 * The channel a window opens another window through.
 *
 * It exists because opening a window is the one native act a screen
 * genuinely needs, and going through a channel keeps the view layer
 * from importing an adapter. the "native menus bound to
 * store actions" is the same idea from the other end, and on Linux it
 * is the only end: the runtime has no application menus there, so a
 * menu is a component and this is what it calls.
 */
export const DesktopWindows: ChannelToken<DesktopWindowsView, DesktopWindowsCommands> = channel<
  DesktopWindowsView,
  DesktopWindowsCommands
>('gesso:windows', { count: 0, id: 0, window: { platform: '', maximized: false, fullScreen: false, focused: true } });

/** Serves `DesktopWindows` to one window. Put it in `channels`. */
export function windowsChannel(app: DesktopApp, window: DesktopWindowHandle): ServedChannel {
  return {
    token: DesktopWindows,
    source: {
      view: { count: app.windowCount, id: new BehaviorSubject(window.id), window: window.state },
      commands: {
        open: () => {
          app.openWindow();
        },
        closeThis: () => {
          window.requestClose();
        },
        minimizeThis: () => {
          window.minimize();
        },
        toggleMaximizeThis: () => {
          window.toggleMaximize();
        }
      }
    }
  };
}

export {
  keepUpToDate,
  macSignedBySameTeam,
  messageBoxRestart,
  signingTeam,
  type AvailableUpdate,
  type DesktopUpdater,
  type KeepUpToDateOptions,
  type UpdateKeeper,
  type UpdateOutcome
} from './updates';
export { createScreenAgent, type ScreenAgent, type ScreenAgentOptions, type ScreenAttachOptions } from './screen';
export {
  messageBoxConfirm,
  serveDesktopAgent,
  type DesktopAgent,
  type DesktopAgentOptions,
  type DesktopServe,
  type ShowMessageBox
} from './agent';

/** One item of an application menu, in the shape Electrobun's `ApplicationMenu.setApplicationMenu` takes. */
export type MenuItem =
  | { type: 'divider' }
  | { label?: string; role?: string; action?: string; accelerator?: string; submenu?: MenuItem[] };

/**
 * The menu every macOS application is expected to have, for
 * `ApplicationMenu.setApplicationMenu` from `electrobun/main`:
 *
 * ```ts
 * ApplicationMenu.setApplicationMenu(standardMenu('My App'));
 * ```
 *
 * Without an Edit menu, macOS sends ⌘V, ⌘C, ⌘X, ⌘A and ⌘Z nowhere, and
 * a text field in the window cannot be pasted into or copied from:
 * keys a person expects to work, and does not think to blame the app's
 * menu for. Each item here is a role, which macOS hands to whatever has
 * focus, so they reach Gesso's text editing as the keyboard would. The
 * application menu brings ⌘Q and ⌘H, and the Window menu ⌘M.
 *
 * Elsewhere the Mac's own items are left out: the application menu
 * (About, Hide, Hide Others, Show All), Paste and Match Style, and
 * Window's Zoom and Bring All to Front, which Electrobun does not do on
 * Windows. There the first menu is File, ending with Quit, and Window
 * has Minimize.
 *
 * `extra` goes after the Edit menu: an application's own menus.
 *
 * @param platform `process.platform`.
 */
export function standardMenu(
  appName: string,
  extra: readonly MenuItem[] = [],
  platform: string = (globalThis as { process?: { platform?: string } }).process?.platform ?? ''
): MenuItem[] {
  const mac = platform === 'darwin';
  return [
    mac
      ? {
          label: appName,
          submenu: [
            { role: 'about' },
            { type: 'divider' },
            { role: 'hide' },
            { role: 'hideOthers' },
            { role: 'showAll' },
            { type: 'divider' },
            { role: 'quit' }
          ]
        }
      : { label: 'File', submenu: [{ role: 'quit' }] },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'divider' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        ...(mac ? [{ role: 'pasteAndMatchStyle' }] : []),
        { role: 'delete' },
        { role: 'selectAll' }
      ]
    },
    ...extra,
    {
      label: 'Window',
      submenu: mac
        ? [{ role: 'minimize' }, { role: 'zoom' }, { type: 'divider' }, { role: 'bringAllToFront' }]
        : [{ role: 'minimize' }]
    }
  ];
}
