---
description: 'Run a Gesso application in Electrobun windows: the application layer in the main process, a webview per window, the files that wire them, and what the transport between them costs.'
---

# Desktop windows

A Gesso application in a desktop window is the same application. The components, layout and paint run in a render worker, as on the web. `gesso-electrobun` moves the other half, the application layer, into the native main process, so your data, files and background work run in the process that owns the windows rather than inside one of them. A [channel](/structure/channels-and-the-barrier) still carries the data, and a screen cannot tell whether the other end is a worker or another process.

<LiveExample id="desktopwindows" height="300" />

The example plays two windows of a stock app in one page. Select a product in one window and sell one: the other window's count changes, and its selection does not. Each window is served a source of its own over one shared store:

<<< @/src/examples/DesktopWindowsExample.tsx#source

## What runs where

| Thread                       | Owns                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| **Main process**             | The application layer (API clients, files, domain and view models) as channels, and the windows |
| **A window's main thread**   | The canvas and the shell's usual work, plus a pump that carries frames to the main process      |
| **A window's render worker** | Components, cells, layout, focus, text and paint. One per window                                |

The pump never reads a message body. It takes the port handshakes the render worker sends and carries each one over Electrobun's RPC as a numbered stream, so a webview's main thread stays a transport and never becomes the application's router.

## The package

| Import                       | Runs in                  | Holds                                                       |
| ---------------------------- | ------------------------ | ----------------------------------------------------------- |
| `gesso-electrobun`           | both                     | `GessoFrame`, the wire format                               |
| `gesso-electrobun/view`      | a webview's main thread  | `createElectrobunBridge`, `windowRoute`, `windowDragIsland` |
| `gesso-electrobun/main`      | the main process         | `serveChannelsToWindow`                                     |
| `gesso-electrobun/desktop`   | the main process         | `createDesktopApp`, `windowsChannel`, `DesktopWindows`      |
| `gesso-electrobun/title-bar` | a window's render worker | `WindowTitleBar`                                            |

The halves have opposite dependencies, so neither can import the other's entry. The package imports nothing from Electrobun either: Electrobun's toolchain puts its SDK into a project rather than installing it from a registry, so your code passes in the two Electrobun-shaped pieces, a function that opens a window and a `send` for each one.

## The files

An Electrobun application has the files a worker application has, plus one that both processes import.

**The contract** is a channel token, as on the web: names, shapes and defaults, with nothing from a window in it. Here it is `Stock`, with the view and commands of the example's contract. Beside it is the RPC schema, one message each way and no requests, because neither a patch nor a command waits for an answer:

```ts
// shared/rpc.ts
import type { RPCSchema } from 'electrobun/view';
import type { GessoFrame } from 'gesso-electrobun';

export type GessoWindowRPC = {
  bun: RPCSchema<{ requests: Record<string, never>; messages: { gessoFrame: GessoFrame } }>;
  webview: RPCSchema<{ requests: Record<string, never>; messages: { gessoFrame: GessoFrame } }>;
};
```

**The main process** makes the store once and opens the windows:

```ts
// main/index.ts
import { BrowserView, BrowserWindow } from 'electrobun/main';
import type { GessoFrame } from 'gesso-electrobun';
import { createDesktopApp, windowsChannel, withWindowRoute } from 'gesso-electrobun/desktop';

import { Stock } from '../shared/stock.contract';
import type { GessoWindowRPC } from '../shared/rpc';
import { createStockStore, stockSource } from './stock';

const store = createStockStore();

const app = createDesktopApp({
  channels: window => [{ token: Stock, source: stockSource(store) }, windowsChannel(app, window)],
  open: (receive, handle) => {
    const rpc = BrowserView.defineRPC<GessoWindowRPC>({
      maxRequestTime: 30_000,
      handlers: { requests: {}, messages: { gessoFrame: (frame: GessoFrame) => receive(frame) } }
    });
    const window = new BrowserWindow({
      title: 'Juniper Stock',
      url: withWindowRoute('views://mainview/index.html', handle.route),
      frame: { width: 980, height: 660, x: 90 + handle.id * 40, y: 90 + handle.id * 40 },
      rpc
    });
    return {
      send: frame => window.webview.rpc?.send.gessoFrame(frame),
      close: () => window.close(),
      onClosed: closed => window.on('close', closed),
      onClosing: closing => window.on('will-close', closing),
      onFocused: focused => window.on('focus', focused)
    };
  },
  onLastWindowClosed: () => process.exit(0)
});

app.openWindow();
```

`open` has one rule: **wire `receive` to the RPC before the window exists.** A window can send a frame the moment it is made, and a window whose first handshake is lost never replicates anything. `channels` is called once for each window as it opens, which is why it can name `app` before `createDesktopApp` returns, and why a selection made inside it belongs to one window.

**`onClosed` is how the main process hears of a window closed from its title bar.** Leave it out and that window stays in `windows` and `windowCount`, and `onLastWindowClosed` never fires for it. `onFocused` sends menu clicks and deep links to the window the person is using.

| On `DesktopApp`        | Is                                                                        |
| ---------------------- | ------------------------------------------------------------------------- |
| `openWindow(options?)` | Opens a window and serves it every channel; at `options.route` if given   |
| `windows`              | The open windows, in the order they opened                                |
| `windowCount`          | How many, as an `Observable` a channel can publish                        |
| `show()`               | Brings the window used last to the front, or opens one when there is none |
| `restoreWindows()`     | Opens the windows a run that crashed had open; false when there are none  |
| `setBadge(count)`      | Puts a count on the application's icon; null or 0 takes it off            |
| `dispose()`            | Closes every window and stops serving                                     |

A `DesktopWindowHandle` has an `id` that is never reused, the `route` it was opened at (or null), the `location` it is at now, `close()`, and `requestClose()`, which asks `beforeClose` first. When `open` returns Electrobun's window as `window`, it also has `state` (whether the window is maximized, full screen or in use), `minimize()` and `toggleMaximize()`, which a [title bar of your own](/structure/desktop-platform#a-title-bar-of-your-own) uses.

**The window's main thread** builds the bridge and hands its `endpoint` to `createApp` where a second worker goes on the web:

```ts
// view/main.ts
import type { GessoFrame } from 'gesso-electrobun';
import { createElectrobunBridge, windowRoute } from 'gesso-electrobun/view';
import { createApp } from 'gesso-framework';
import { Electroview } from 'electrobun/view';

import type { GessoWindowRPC } from '../shared/rpc';

const bridge = createElectrobunBridge({
  send: frame => view.rpc?.send.gessoFrame(frame),
  onColorScheme: scheme => shell.setPlatformColorScheme(scheme)
});
const view = new Electroview({
  rpc: Electroview.defineRPC<GessoWindowRPC>({
    maxRequestTime: 30_000,
    handlers: { requests: {}, messages: { gessoFrame: (frame: GessoFrame) => bridge.receive(frame) } }
  })
});

const shell = createApp({
  renderWorker: () => new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' }),
  appLogicWorker: bridge.endpoint,
  history: { mode: 'memory', initialUrl: windowRoute() },
  onOpenUrl: url => bridge.openUrl(url),
  onOpenRoute: url => bridge.openRoute(url)
});
shell.mount('#app');
```

The shell treats the endpoint as a worker it was given: it wires it up and never closes it. Besides `endpoint` and `receive(frame)`, the bridge has `openUrl`, `openRoute` and `dispose()`; [the platform in a desktop window](/structure/desktop-platform) covers the first two and the appearance.

**The render worker** is the web's, plus one channel about windows:

```ts
// view/render.worker.ts
import { DesktopWindows } from 'gesso-electrobun/desktop';
import { renderRoot } from 'gesso-framework';

import { Stock } from '../shared/stock.contract';
import { App } from './App';

renderRoot(App).useChannel(Stock).useChannel(DesktopWindows);
```

## Two windows share one source

A second window costs no code. `provide` keeps a separate record of what it has sent each client, so a second window is a second handshake against the same observables. The windows agree because they read one source, not because anything keeps them in step, and a window that opens late starts from the current state.

A screen opens a window through a channel, not a native call. `DesktopWindows` publishes `count` and this window's `id`, and takes `open()` and `closeThis()` (and, for a title bar the page draws, `window`, `minimizeThis()` and `toggleMaximizeThis()`):

```tsx
const windows = ctx.channel(DesktopWindows);

<Button label="New window" onClick={() => windows.send.open()} />;
```

Decide what belongs to a window and what belongs to the application. A selection, a search query and a scroll position belong to the window, so make them inside the `channels` function. The data underneath is shared, so a sale in one window reaches the other's list while its selection stays where the person left it.

## Windows that open where they were left

Electrobun opens a window at the `frame` it is given and forgets it when it closes. `rememberWindows` keeps each window's position, size and whether it was maximized in a file, and gives them to the next window of the same name:

```ts
import * as fs from 'node:fs';
import { join } from 'node:path';
import { BrowserWindow, Screen, Utils } from 'electrobun/main';
import { rememberWindows } from 'gesso-electrobun/desktop';

const memory = rememberWindows({
  file: join(Utils.paths.userData, 'windows.json'),
  fs,
  displays: () => Screen.getAllDisplays()
});

// in `open`, around the window it makes:
const place = memory.place('main', { width: 980, height: 660 }); // for the first time
const window = new BrowserWindow({ title: 'Juniper Stock', frame: place.frame /* … */ });
place.follow(window);
```

The name is a kind of window, `'main'` or `'preferences'`. Several open at once each keep a place, and a new one takes the place left most recently that no open window has. A window whose display has been unplugged opens on one that is there, and one too large for its display is made to fit.

**Keep the `follow` line even if you only want the frame.** A Mac measures a new window's `frame` without its title bar and reports it with one, so a window made from its last frame alone grows a little on every launch. `follow` puts it back exactly.

A window left in full screen opens at the size it had before. How many windows were open, and at which routes, is kept for a run after a crash (below) and not after an ordinary quit: open those yourself.

## Keeping a window with unsaved work open

`beforeClose` is asked before a window closes. Return true to let it, false to keep it open, or a promise while you ask the person:

```ts
import Electrobun, { Utils } from 'electrobun/main';

async function askToSave(): Promise<boolean> {
  const { response } = await Utils.showMessageBox({
    type: 'warning',
    message: 'Save your changes before closing?',
    buttons: ['Save', 'Cancel', 'Close without saving'],
    defaultId: 0,
    cancelId: 1
  });
  if (response === 0) await save();
  return response !== 1;
}

const app = createDesktopApp({
  // …channels and open, as above
  events: Electrobun.events,
  beforeClose: () => (unsaved.value ? askToSave() : true)
});
```

It is handed the window, and `'close'` or `'quit'` for what is happening. It needs two things: `onClosing` from `open`, for the title bar's button, and `events`, for a quit from the menu, the Dock or `process.exit`. The window waits for the promise, and closing it again meanwhile asks nothing more. A quit asks each window in turn, and closes none unless all of them agree. If `save` fails, let it throw: the window stays open, and the error goes to the console.

`unsaved` has to be something the main process can see, so a page that holds edits of its own sends that through a channel. `ShellService.warnOnLeave` is the browser's own warning, and does not stop a desktop window.

Return a plain `true` when nothing is unsaved, not a promise of one. Electrobun wants its answer at once, so a promise has the quit refused and then asked for again, and a restart into an update becomes an ordinary quit, with the update offered at the next launch.

`window.close()`, `app.dispose()` and a system that ends the application itself do not ask. [`rememberSession`](#coming-back-from-a-crash) keeps a draft through the last of those.

## Coming back from a crash

Two things can die. A window's page runs in a process of its own, which the system may end for its memory. And the main process, which has the application's state, can throw an error nothing catches, or be killed.

**A page that dies** leaves its window up, showing the last thing it drew and answering nothing. Give the transport a `reload` and the page is loaded again, at the route it was at:

```ts
// in what `open` returns
reload: route => window.webview.loadURL(withWindowRoute('views://mainview/index.html', route));
```

What it showed comes back by itself, because the state it replicates is in the main process. What only the page held is lost: a scroll offset, and text not yet sent to a channel. The transport asks each page whether it is there, and one that has not answered for 10 seconds is taken to have died; `pageTimeoutMs` changes that, and 0 turns it off. A page that dies again within a minute has its window replaced by one at the application's start, in case the route was the cause, and after a third time the window is left alone. `onPageLost(window, { recovery })` hears of each, with `reload`, `replace` or `none`.

A page whose main thread is stuck counts as dead, so a breakpoint in `view/main.ts` reloads it. One in a component does not, since components run in a worker. A page that is hidden, or has a print dialog up, is left alone until it is back.

**A main process that dies** takes the state with it, so what the next run should have is kept in a file as it changes:

```ts
import Electrobun, { Utils } from 'electrobun/main';
import { rememberSession } from 'gesso-electrobun/desktop';

const session = rememberSession({
  file: join(Utils.paths.userData, 'session.json'),
  fs,
  events: Electrobun.events
});

const draft = new BehaviorSubject(session.kept<string>('draft') ?? '');
session.keep('draft', draft);

const app = createDesktopApp({ session /* … */ });
if (!app.restoreWindows()) app.openWindow();
```

`restoreWindows` opens the windows that were open, each at its route, and `keep` holds any plain value by name. They are written at most twice a second, so the last half second can be lost. After an ordinary quit there is nothing to restore, `kept` answers undefined and `restoreWindows` opens nothing. If a restored run crashes again within 10 seconds, the one after it starts afresh, so that a value which breaks the application cannot keep it from opening. `session.crashed` says whether the last run ended badly, for a message or a report.

- **The file is plain text** in the application's data folder. Do not keep a password or a token in it.
- **It is not where documents are saved.** Keep a draft here and the document in a file or a database.
- **Nothing starts the application again.** The person does; it then goes on where it was.

## Serving a window yourself

`createDesktopApp` is built on `serveChannelsToWindow`, which serves channels to one window and knows nothing about opening or closing any. It returns `receive(frame)`, `setColorScheme(scheme)` and `dispose()`. Use it when something else already manages the windows. It is `serveRemoteChannels` from `gesso-framework/remote`, the same pair that carries [channels from another process](/structure/channels-from-another-process) over a WebSocket.

## What the transport does

Each message is `JSON.stringify`, then AES through WebCrypto, then a WebSocket.

- **Latency is a frame and more, so never wait for a command in an interaction.** A command's effect comes back as a patch, and a [request](/structure/channels-and-the-barrier#request) for how it ended takes as long. Keep hover, the caret, a pressed state and a scroll offset in the render worker, and show progress while a request is out.
- **A message over about 8 MiB fails, and only a timeout says so.** So the adapter splits any serialized message longer than `DEFAULT_CHUNK_BYTES` (1 MiB) and joins it on the other side. You do not turn this on; `chunkBytes` exists for tests.

## Limits

- **On Windows only the scaffold has run, in CI.** [Gesso on Electrobun](/structure/gesso-on-electrobun#what-works-on-which-engine) lists what each engine has run.
- **The gate that opens a window opens the scaffold.** [`pnpm check:desktop`](/structure/gesso-on-electrobun#checking-the-template) runs it on macOS, Windows and Linux. The rest of the transport, such as a message split and joined, is covered by specs and not in a window.
- **`undefined` does not cross.** The transport is JSON, which drops it. Publish `null` instead.
- **A frozen render worker is not noticed.** The page's main thread still answers for it, so the window is not reloaded.
- **The main process has no console forwarding.** Render-worker errors reach `onError` as on the web; what the main process logs stays in its own output.

## Next

[The platform in a desktop window](/structure/desktop-platform): the appearance, a title bar of your own, links, new windows at a route, menus and the badge.
