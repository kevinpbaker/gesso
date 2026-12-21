---
description: 'What changes for a Gesso application inside an Electrobun window: the appearance the main process pushes, links that leave the app or open a new window, redirects and menus.'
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

Your own menus go in its second argument, between Edit and Window.

## Limits

- **A window opened at a route has not been opened natively.** The frame, the default `openWindow({ route })` and the fragment are specced; that `views://` keeps the fragment in a real webview is reasoned, not run.
- **Windows has run none of this**; [Gesso on Electrobun](/structure/gesso-on-electrobun#what-works-on-which-engine) has what each engine has run.

## Next

[Gesso on Electrobun](/structure/gesso-on-electrobun): scaffold a desktop project, run it, and build it.
