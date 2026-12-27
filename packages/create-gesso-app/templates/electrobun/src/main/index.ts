/**
 * The main process: the application's state, and the windows that
 * replicate it.
 *
 * Nothing about a component, a layout or a pixel appears in this file,
 * and nothing about a window appears in the render worker. What the
 * two sides share is the channel token in `src/shared/Counter.ts`.
 *
 * A second window is free: `createDesktopApp` serves the same
 * observables to every window it opens, each with its own record of
 * what that window has already seen, so two windows agree by
 * construction rather than by synchronising.
 */
import * as ffi from 'bun:ffi';
import * as fs from 'node:fs';
import { join } from 'node:path';

import Electrobun, {
  ApplicationMenu,
  BrowserView,
  BrowserWindow,
  ContextMenu,
  Dock,
  Screen,
  Utils
} from 'electrobun/main';
import { BehaviorSubject, map } from 'rxjs';

import type { GessoFrame } from 'gesso-electrobun';
import {
  createDesktopApp,
  electrobunNative,
  rememberSession,
  rememberWindows,
  replaceFile,
  standardMenu,
  systemColorScheme,
  windowsChannel,
  withWindowRoute
} from 'gesso-electrobun/desktop';
import { serve } from 'gesso-framework';

import { Counter } from '../shared/Counter';
// Describes the channels for agents. Written by `hutch run channels`.
import '../shared/channels.described';
import type { GessoWindowRPC } from '../shared/rpc';
import { startAgent } from './agent';
import { startUpdates } from './updates';

// Without an Edit menu, macOS sends ⌘V and ⌘C nowhere, and text fields cannot be pasted into.
ApplicationMenu.setApplicationMenu(standardMenu('Gesso app'));

/**
 * What was going on when the application last crashed, if it did: the
 * windows, which `restoreWindows` below opens again, and whatever is kept
 * here by name. After an ordinary quit there is none of it.
 */
const session = rememberSession({
  file: join(Utils.paths.userData, 'session.json'),
  fs,
  events: Electrobun.events
});

/** The application's whole state, in the process that owns it. */
const count = new BehaviorSubject(session.kept<number>('count') ?? 0);
session.keep('count', count);

/**
 * The appearance every window is told about.
 *
 * It starts as the desktop's own and follows it when it changes, read
 * here because a window cannot be trusted to know: WebKitGTK reports
 * light on a desktop made dark through its settings rather than its GTK
 * theme. The Dark switch in the window sets it too, until the desktop
 * next changes.
 */
const dark = new BehaviorSubject(true);
systemColorScheme().subscribe(scheme => dark.next(scheme === 'dark'));

/** The counter, served to every window and to AI agents alike. */
const counter = serve(Counter, {
  view: { count, dark },
  commands: {
    increment: (by: number) => count.next(count.value + by),
    setDark: (next: boolean) => dark.next(next)
  }
});

/** Where the person left each window, kept with the application's own data, so it opens there next time. */
const memory = rememberWindows({
  file: join(Utils.paths.userData, 'windows.json'),
  fs,
  displays: () => Screen.getAllDisplays()
});

/** The window's page, at a route when it has one to start at; see `windowRoute` in the view. */
const page = (route: string | null) => withWindowRoute('views://mainview/index.html', route);

const app = createDesktopApp({
  session,
  // With these and `onClosing` below, a `beforeClose` here is asked before
  // a window closes or the application quits, and can keep it open while
  // there is unsaved work. Nothing here has any.
  events: Electrobun.events,
  channels: window => [
    counter,
    // What a window opens another window through. Without it a screen
    // would have to import this adapter to do it.
    windowsChannel(app, window)
  ],
  open: (receive, handle) => {
    const rpc = BrowserView.defineRPC<GessoWindowRPC>({
      maxRequestTime: 30_000,
      handlers: {
        requests: {},
        // Wired before the window exists, because the first handshake
        // arrives as soon as the page loads and a lost handshake is a
        // window that never replicates anything.
        messages: { gessoFrame: (frame: GessoFrame) => receive(frame) }
      }
    });
    // Every window here is of one kind. A preferences window would have a name of its own.
    const place = memory.place('main', {
      width: 460,
      height: 360,
      x: 100 + handle.id * 60,
      y: 120 + handle.id * 40
    });
    const window = new BrowserWindow({
      title: '{{name}}',
      // The route a Cmd-click asked for, if any.
      url: page(handle.route),
      frame: place.frame,
      rpc
    });
    place.follow(window);
    return {
      send: (frame: GessoFrame) => window.webview.rpc?.send.gessoFrame(frame),
      close: () => window.close(),
      // A window whose page has died is given a new one, where it was.
      reload: route => window.webview.loadURL(page(route)),
      // A window closed from its title bar, or brought to the front, is
      // heard of only here: it is what keeps the window count true and
      // sends a menu click to the window in use.
      onClosed: closed => window.on('close', closed),
      // Its close button asks `beforeClose` first.
      onClosing: closing => window.on('will-close', closing),
      onFocused: focused => window.on('focus', focused),
      // A save dialog stays in front of the window that asked for it, and
      // with `ffi` below the title bar is drawn in the page's appearance.
      nativeWindow: window.ptr,
      // What a title bar your own page draws needs (`WindowTitleBar`).
      window
    };
  },
  colorScheme: dark.pipe(map(on => (on ? 'dark' : 'light'))),
  // What a screen's `NativeService` is answered with: Electrobun's file
  // dialog, clipboard, notifications and menus, the system's own save
  // dialog, a file shown in its folder, a count on the application's icon,
  // and the urls the operating system opens the application at
  // (`app.urlSchemes` in electrobun.config.ts). A menu a screen sets
  // replaces the one above.
  native: electrobunNative({
    Utils,
    ApplicationMenu,
    ContextMenu,
    events: Electrobun.events,
    readFile: path => Bun.file(path).bytes(),
    // A save that fails leaves the old file as it was; use it for the files you save here, too.
    writeFile: replaceFile,
    Dock,
    ffi
  }),
  // For the title bar, on macOS: this package does not import `bun:ffi` itself.
  ffi,
  onOpenUrl: url => {
    // The application decides what it is willing to hand to the
    // operating system; the adapter only carries the request.
    if (url.startsWith('https://')) {
      Utils.openExternal(url);
    }
  },
  onLastWindowClosed: () => {
    // A desktop application usually stops here. One with a tray or a
    // menu bar would not, which is why this is a callback and not an
    // exit the adapter takes on its own.
    process.exit(0);
  }
});

if (!app.restoreWindows()) {
  app.openWindow();
}

/**
 * The same channel, served to AI agents over MCP on this machine, in a
 * development build only; `./agent.ts` says why, and how to offer it in
 * a release.
 *
 * An agent such as Claude Code connects with the line this prints, then
 * reads the count and sends `increment` and `setDark` the way a window
 * does, and the windows follow. `channels.described.ts`, imported above,
 * is what tells the agent what each command is for; `hutch run channels`
 * rewrites it after a contract changes, and every other script does so
 * first.
 */
startAgent('{{name}}', [counter]).catch(error => console.error('Agents cannot connect:', error));

/**
 * A released build keeps itself current: shortly after launch and then
 * every six hours it looks for a newer release on its own channel,
 * downloads it in the background, and asks before restarting into it.
 * On a Mac it first refuses one not signed by this build's own Apple
 * team; `./updates.ts` says how.
 *
 * It looks nowhere in `hutch run dev`, and nowhere in a build made
 * without `RELEASE_BASE_URL` (see `electrobun.config.ts`), so it is
 * safe to leave on while you work. It returns `checkNow()`, which is
 * what a "Check for Updates…" menu item would call.
 */
startUpdates('{{name}}');
