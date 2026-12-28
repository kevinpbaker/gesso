---
description: 'What changes for a Gesso application inside an Electrobun window: the appearance the main process pushes, a title bar the page draws, links that leave the app or open a new window, menus, and the badge on its icon.'
---

# The platform in a desktop window

A shell written for a browser gets a few things wrong in a desktop window: the webview can misreport dark mode, a link has no browser to open in, and the window has no address bar or tabs. `gesso-electrobun` fixes each of these by having the main process tell the window, or by sending the window's request to the main process. This page assumes the files from [desktop windows](/structure/desktop-windows).

<LiveExample id="desktopappearance" height="320" />

<<< @/src/examples/DesktopAppearanceExample.tsx#window

The example draws two windows of Juniper Stock in one canvas, the way [desktop windows](/structure/desktop-windows) does. Its Appearance setting stands in for the main process: change it and the stock window follows, while the packing slip, whose page asked for `light`, stays light.

These requests and the appearance travel as `control` frames beside the channels, because they are the adapter's own traffic, not your application's data.

## The appearance

On the web, [shell services](/structure/shell-services) read `prefers-color-scheme` through `matchMedia`. In an Electrobun window on WebKitGTK, that reported light on a desktop in dark mode: WebKitGTK answers from the GTK theme, and a desktop set to dark through the freedesktop portal or `gsettings` (Hyprland, Sway, KDE) leaves the GTK theme light. So the main process reads the desktop's own setting and tells every window:

```ts
import { createDesktopApp, systemColorScheme } from 'gesso-electrobun/desktop';

createDesktopApp({ colorScheme: systemColorScheme() /* … */ });
```

Each window gets the value as it changes, and a new window gets it as it opens. In the window it arrives at the bridge's `onColorScheme`. Pass it to `shell.setPlatformColorScheme`, which stops the shell watching the media query and makes `auto` mean what it was told. A screen that asks for `light` or `dark` through `ShellService.preferColorScheme` still gets it. Do not pass it to `setColorScheme`, which would overwrite that request on every report.

**`systemColorScheme()` reads the setting where each platform keeps it**, because Electrobun has no appearance API. On Linux it asks the freedesktop portal's `color-scheme` (with `gdbus`, then `busctl`), then GNOME's `color-scheme` setting, then whether the GTK theme's name ends in `-dark`, and hears a change as the portal announces it. On macOS it reads `AppleInterfaceStyle`, on Windows `AppsUseLightTheme`, and reads again every five seconds. A source that is missing counts as no answer; with none at all it says nothing, and the window keeps what its webview reports. `readSystemColorScheme()` is the same answer once.

Any observable of `light` and `dark` will do in its place: an app setting, or the system's with a setting on top, which is what the scaffold does. Its **Dark** switch writes a `BehaviorSubject` that `systemColorScheme()` also writes whenever the desktop changes.

A webview's RPC does not listen until its page has loaded, and the window opens before that, so **anything the main process sends before the window has spoken is lost.** Channels never notice, because a channel starts with the window asking. `createDesktopApp` keeps the latest appearance and sends it when the window's first frame arrives. Anything else you push needs the same care.

On macOS, the title bar is AppKit's and keeps the system's appearance unless it is told. Pass `bun:ffi` as `ffi` and return each window's `nativeWindow` (Electrobun's `window.ptr`) from `open`, and `createDesktopApp` draws each title bar in the appearance its page was asked for:

```ts
import * as ffi from 'bun:ffi';

createDesktopApp({
  ffi,
  open: (receive, handle) => {
    // …the RPC and the window, as on the desktop windows page
    return { send, close: () => window.close(), nativeWindow: window.ptr };
  }
});
```

## A title bar of your own

`WindowTitleBar` is a title bar your page draws, so it can hold a menu, a search field or whatever else the window needs. It moves the window when dragged and maximizes it when pressed twice. On Windows and Linux it draws the buttons to minimize, maximize and close; a Mac keeps its own three, and the bar leaves them room.

```tsx
// the render worker
import { WindowTitleBar } from 'gesso-electrobun/title-bar';

<column width={percent(100)} height={percent(100)}>
  <WindowTitleBar title="Juniper Stock" leading={<AppMenus />}>
    <Button label="Share" size="small" variant="plain" onClick={share} />
  </WindowTitleBar>
  <StockList />
</column>;
```

`leading` goes before the title and the children after it, before the window's buttons. The window is dragged by the title and the empty part around it, and by nothing else, so a control in the bar needs no marking. `labels` translates the names of the buttons.

It needs a line in each of the other two places:

```ts
// the window: what the system finds under the pointer is an element of the page
import { windowDragIsland } from 'gesso-electrobun/view';

createApp({ islands: [windowDragIsland] /* … */ });

// the main process: a window without the system's bar, and what the drawn one asks of it
import { drawnTitleBar } from 'gesso-electrobun/desktop';

const window = new BrowserWindow({ ...drawnTitleBar(), title: 'Juniper Stock' /* … */ });
return { window /* … and the rest of what `open` returns */ };
```

The render worker uses the `DesktopWindows` channel, and `channels` serves `windowsChannel(app, window)`, as on [desktop windows](/structure/desktop-windows#the-files). For a bar of another height, give the same `height` to `WindowTitleBar` and to `drawnTitleBar`, which is how a Mac's buttons stay in the middle of it.

For a bar that is not like this one, draw your own. `windows.view.window` on the channel is what the window is (`platform`, `maximized`, `fullScreen` and `focused`), `windows.send` has `minimizeThis`, `toggleMaximizeThis` and `closeThis`, and an [`Island`](/guide/dom-islands) of `WindowDrag`, which `gesso-electrobun/title-bar` exports, is a part that moves the window.

- **A window made with `drawnTitleBar()` has no menu bar on Windows.** Electrobun gives none to a window without a title bar. Put a [Menu bar](/components/menu-bar) in `leading`, as on Linux.
- **Windows shows no layout choices over Maximize.** It shows them only over its own button. Dragging the window to an edge of the screen, or Windows and an arrow key, still arranges it.

## A link that leaves the window

In a webview, `window.open` opens another webview or nothing, and a link in a desktop application belongs in the person's browser, which only the main process can reach. `ShellService.openUrl` still works in a component; the request goes through the bridge to the main process:

```ts
// in the window
createApp({ onOpenUrl: url => bridge.openUrl(url) /* … */ });

// in the main process
createDesktopApp({
  onOpenUrl: (url, window) => {
    if (url.startsWith('https://')) Utils.openExternal(url);
  }
});
```

**The adapter does not call `openExternal` itself.** Which urls to hand to the operating system is your decision, so the request arrives with the window that asked and stops there.

## A link that opens another window

A Cmd-click or Ctrl-click on an in-app [Link](/components/link) asks the shell to open that route somewhere new (`ShellService.openRoute`). A window has no tabs, so somewhere new is another window at that route. Pass `onOpenRoute: url => bridge.openRoute(url)` to `createApp`. In the main process the default answer is `app.openWindow({ route: url })`; pass `onOpenRoute(url, window)` to `createDesktopApp` to decide otherwise. An `href` link always sends `openUrl`, however it is clicked.

The new window learns its route from the page it loads. `open` is handed the window, whose `route` is the route or null. `withWindowRoute(viewUrl, route)` writes the route into the view url's fragment, and `windowRoute()` in the window reads it back before `createApp` starts its memory history there ([routing](/structure/routing) has the history modes). A fragment, not a query, because the fragment never reaches Electrobun's `views://` handler. An `open` that ignores the route still works, and opens every window at the start.

## A redirect that leaves the app

`ShellService.redirect` needs no bridge. Its default is `window.location.assign`: the webview goes to the url and comes back when the server redirects back, which suits a sign-in against a server the window can reach. A desktop app often wants the sign-in in the person's browser instead, with a deep link to come back through. Pass `onRedirect` to `createApp` for that:

```ts
createApp({ onRedirect: url => bridge.openUrl(url) /* … */ });
```

The shell has already refused any url that is not http, https or the page's own scheme before it calls `onRedirect`.

## Menus

A menu item should call the same handler a channel command calls, so there is one path into your application and no menu-only code. **Linux has no application menus**, so build the menus your app needs inside the window from the component library ([Menu bar](/components/menu-bar)), bound to the commands, and add native menus on the platforms that have them, calling the same handlers.

On macOS one native menu is required. Without an **Edit** menu, macOS sends ⌘C, ⌘V, ⌘X, ⌘A and ⌘Z nowhere, and a text field cannot be pasted into. `standardMenu` is the menu every Mac app has, as the plain data Electrobun takes. Its Edit items are roles, which macOS hands to whatever has focus, so they reach Gesso's text editing as the keyboard would:

```ts
import { ApplicationMenu } from 'electrobun/main';
import { standardMenu } from 'gesso-electrobun/desktop';

ApplicationMenu.setApplicationMenu(standardMenu('Juniper Stock'));
```

Your own menus go in its second argument, between Edit and Window. On Windows and Linux it leaves out the Mac's own items (the application menu, Paste and Match Style, Zoom, Bring All to Front): the first menu is File, ending with Quit, and Window has Minimize.

## A tray icon

`desktopTray` puts an icon in the macOS menu bar, the Windows notification area or a Linux panel, with a menu that can be an observable, so it follows your state. It is made in the main process and works with no window open:

```ts
import * as ffi from 'bun:ffi';
import { Tray } from 'electrobun/main';
import { desktopTray } from 'gesso-electrobun/desktop';

const tray = desktopTray({
  Tray,
  ffi,
  title: 'Juniper Stock',
  image: 'views://assets/tray.png',
  icon: 'views://assets/tray.ico', // for Windows, which loads only an .ico
  menu: paused.pipe(
    map(on => [
      { label: 'Open Juniper Stock', action: 'open' },
      { label: 'Pause syncing', action: 'pause', checked: on },
      { type: 'divider' },
      { label: 'Quit', action: 'quit' }
    ])
  ),
  onAction: action => {
    if (action === 'open') app.show();
    if (action === 'pause') paused.next(!paused.value);
    if (action === 'quit') process.exit(0);
  }
});
```

`app.show()` brings the window used last to the front, or opens one when there is none. Return a `show` from `open` for it: `() => { if (window.isMinimized()) window.unminimize(); window.show(); }`. Any click on the icon opens the menu, on every system, so what a click would have done is the first item. On macOS the image is drawn in the menu bar's own colour, from its alpha alone; pass `template: false` for one whose colours matter. `ffi` is for Windows, where the menu of Electrobun 2.0.8's own `Tray` opens and nothing chosen from it is heard ([electrobun#649](https://github.com/blackboardsh/electrobun/issues/649)); `desktopTray` puts that right.

**To go on with no window open**, set `runtime: { exitOnLastWindowClosed: false }` in `electrobun.config.ts`, or Electrobun quits by itself, and ask whether the person can see the icon before relying on it:

```ts
onLastWindowClosed: () => {
  if (!tray.shown) process.exit(0);
};
```

A Linux desktop may have nowhere to show one. GNOME needs its AppIndicator extension for it. `tray.shown` is false there, and an application that stayed would have no way back to its window.

## A badge on the icon

A count over the application's icon, in the Dock or the taskbar, for the messages nobody has read. From the main process:

```ts
unread.subscribe(count => app.setBadge(count));
```

0 or null takes it off. `setBadge` answers null, or why no badge was set. A screen can set it too, with `ctx.inject(NativeService).setBadge(3)`. Both need the `native` below, given Electrobun's `Dock` for macOS and `ffi` for the other two.

- **On macOS** it is the Dock's own badge.
- **On Windows** the count is drawn over each window's button in the taskbar, 99+ at the most. An application with no window open has no button to draw it on.
- **On Linux** it goes to whatever panel shows one: KDE's, Ubuntu's dock, Dash to Dock. Plain GNOME shows none, and nothing says so. A panel knows an application by its desktop entry, which one that is installed has and `hutch run dev` has not, so there `setBadge` says it found none. Pass `desktopFile: 'juniper-stock.desktop'` to `electrobunNative` if yours is not in the person's own applications folder.
- **In a browser** it shows on an installed application and in no ordinary tab, by the web's Badging API.

## Global shortcuts

A menu's `accelerator` works while your application is in front. A global shortcut works whatever is in front:

```ts
import { GlobalShortcut } from 'electrobun/main';
import { globalShortcuts } from 'gesso-electrobun/desktop';

const shortcuts = globalShortcuts({ GlobalShortcut });
const why = shortcuts.set('open', 'CommandOrControl+Shift+Space', () => app.show());
if (why !== null) console.warn(`No shortcut opens the window: ${why}`);
```

A shortcut has a name, so the person can choose its keys: `set` it again with others and it moves, or stays as it was when they are refused. `set` answers null, or why it did not, in words you can show: a modifier or key that is not one, keys another application has, or keys a person types, such as a bare `K`. Give your application a setting for the keys, because there is no choice that is free on every computer.

**Under Wayland it sets none**, and says so. Electrobun listens through X11, and there an application is told only of keys pressed in X11 windows. On X11, keys another application has are not refused either: `set` answers null and nothing is heard, which Electrobun cannot tell.

## Native services

File pickers, the clipboard, notifications, menus and deep links have one API, `NativeService`, which a component injects the same way in a browser tab and in a desktop window. In a tab the shell answers it with the web's own APIs. In a window, pass the bridge's `native` to the shell and an `electrobunNative` to `createDesktopApp`, and the main process answers it with Electrobun's:

```ts
// the window
createApp({ appLogicWorker: bridge.endpoint, native: bridge.native /* … */ });

// the main process
import * as ffi from 'bun:ffi';
import Electrobun, { ApplicationMenu, ContextMenu, Dock, Utils } from 'electrobun/main';
import { createDesktopApp, electrobunNative, replaceFile } from 'gesso-electrobun/desktop';

createDesktopApp({
  native: electrobunNative({
    Utils,
    ApplicationMenu,
    ContextMenu,
    events: Electrobun.events,
    readFile: path => Bun.file(path).bytes(),
    writeFile: replaceFile,
    Dock,
    ffi
  })
  /* … */
});
```

A screen then asks without knowing which it is in:

```ts
const native = ctx.inject(NativeService);
native.setMenu([{ label: 'File', submenu: [{ label: 'Open…', action: 'open', accelerator: 'CommandOrControl+O' }] }]);
ctx.effect(native.actions, async action => {
  if (action === 'open') {
    const [file] = await native.pickFiles({ accept: [{ extensions: ['.md'] }] });
    // file.bytes on both; file.path only on a desktop
  }
});
ctx.effect(native.deepLinks, url => router.navigate(new URL(url).pathname));
```

Where the two cannot do the same thing, `native.capabilities` says so rather than pretending. A browser and Linux have no menu bar, so `capabilities.menuBar` is false there: draw `native.menu` with the [Menu bar](/components/menu-bar) and call `native.activate(action)` from its items, and `actions` emits exactly as the native menu would. A browser gives no file paths, so `file.path` is null. On macOS the menus you set are put inside the application and Edit menus, so ⌘C and ⌘V keep working.

A menu click goes to the window in front, which is the one last focused when `open` returns `onFocused`, and otherwise the newest until you call `app.setFrontWindow(handle)`. A deep link goes there too; one that arrives before any window is listening is kept for the first that is, unless `onDeepLink` takes it. On the web a deep link is the `gesso-link` query parameter the page was opened with, which is what a `navigator.registerProtocolHandler('web+myapp', '/?gesso-link=%s')` produces.

### Saving a file

`saveFile` asks where, writes there, and resolves with what came of it:

```ts
const saved = await native.saveFile({
  name: 'orders.csv',
  contents: csv, // a string, or bytes
  accept: [{ description: 'CSV files', extensions: ['.csv'] }]
});
if (saved.outcome === 'failed') toast(`Not saved: ${saved.error}`);
```

Read `outcome` rather than testing for a file. `cancelled` is the person deciding against it, and `failed` is a full disk or a folder they may not write to, which they need to hear about. `saved.files[0]` is the file as saved, with its `path` on a desktop.

**The dialog is the system's own**, and asks before it replaces a file. Electrobun has none, so gesso shows `NSSavePanel` on macOS, `GetSaveFileNameW` on Windows, and the desktop portal's on Linux, with `zenity` or `kdialog` where there is no portal. The first two need `ffi`. The main process goes on serving its windows while a dialog is open.

- **In a browser** it is the save picker, or a download where the browser has none; `capabilities.saveDialog` says which. Call it from the click handler, before anything slow.
- **For a file the main process holds**, leave out `contents`: a desktop only asks, and `path` is where your own code writes, with `replaceFile`. A save that starts in the main process calls `showSaveDialog(options, ffi)`, which resolves with the path or null.
- **For Save after the first Save As**, send the path to a [channel](/structure/channels-and-the-barrier) command and write it there with `replaceFile`. `saveFile` always asks, so a page cannot write to a path nobody chose.
- **On macOS and Windows** a name typed without an extension gets the first one in `accept`. Linux leaves the name as typed.

**A save that fails leaves the old file as it was.** On a desktop the new file is written beside the old one, put on the disk, and moved over it, so a full disk or a crash part way costs the person nothing they had. The file keeps its permissions and its owner, and a link still leads to it. For that moment the disk needs room for both.

`replaceFile(path, contents)` is that write, for the saves your main process makes itself. `Bun.write` and `writeFile` empty the file first, so keep them for files nobody would miss:

```ts
import { replaceFile } from 'gesso-electrobun/desktop';

await replaceFile(path, csv); // a string, or bytes; rejects with why it could not
```

A `writeFile` of your own given to `electrobunNative` is protected the same way: it is handed a new file beside the one the person chose, with the same extension, and what it wrote is moved into place once its promise resolves. So return that promise, and take the path the person chose from what `saveFile` resolves with.

### Showing a file in its folder

`showInFolder` opens the system's file manager with the file chosen in it:

```ts
const { files } = await native.saveFile({ name: 'orders.csv', contents: csv });
const path = files[0]?.path;
if (path) await native.showInFolder(path);
```

It answers `failed`, with why, for a file that is no longer there or when no file manager answered. Finder and File Explorer do not say whether they showed it. A browser has no path to show, so `capabilities.showInFolder` is false there and the button for it should not be drawn.

In the main process it is `showInFolder(path, { Utils })`, which resolves with null or with why not. Use it on Linux in place of Electrobun's `Utils.showItemInFolder`, which passes the path through a shell and only opens the folder.

### Files dragged out of the window

A [`dragOut`](/interaction/drag-and-drop#out-of-the-application) with files needs nothing more than the `native` above. The main process puts the files on disk, and on macOS and Windows runs the system's own drag through `ffi`, so any number of files go at once. `capabilities.dragFiles` is false without `ffi` there.

## Limits

- **A window opened at a route has not been opened natively.** The frame, the default `openWindow({ route })` and the fragment are specced; that `views://` keeps the fragment in a real webview is reasoned, not run.
- **`print` is the webview's own**, not Electrobun's, and macOS has none; see [Printing and PDF files](/rendering/printing#printing-on-a-desktop).
- **Of the native services, only `saveFile`, `showInFolder` and the badge have run in a webview.** `pnpm check:desktop` saves a file through the real dialog on macOS, Windows and Linux (through the portal; `zenity` was tried by hand and `kdialog` was not) and shows it in Finder and File Explorer, where it looks for the folder and not for which file is chosen. On Linux a script stands in for the file manager and for the panel that would show the badge. The rest are specced against a stand-in for Electrobun's API. The payload of a menu click (`data.action`), where Electrobun has menus, and a context menu that closes with nothing chosen (it is answered only when the next one opens) are guesses until they run.
- **The tray and global shortcuts have run in CI and nobody has used them.** `pnpm check:desktop` presses a shortcut and chooses from the tray's menu from outside the application on macOS, Windows and Linux. On Linux a script stands in for the panel, so no real one has shown the icon, and there the shortcut was pressed on X11.
- **Files dragged out of a window have run in CI and nobody has used them.** `pnpm check:desktop` drags two with the real pointer into a folder open in Finder and in File Explorer, and reads them there. On Linux a script stands in for the file manager and is handed one.
- **The drawn title bar has run in CI and nobody has used it.** `pnpm check:desktop` drags a window by it on macOS, Windows and Linux, presses a button in it, and on Windows maximizes and restores the window from it. Linux there has no window manager, so its Maximize has run nowhere.
- **On Windows only the scaffold has run, on a CI runner**; [Gesso on Electrobun](/structure/gesso-on-electrobun#what-works-on-which-engine) has what each engine has run.

## Next

[Gesso on Electrobun](/structure/gesso-on-electrobun): scaffold a desktop project, run it, and build it.
