---
description: 'Get a Gesso application from scaffold to native window on Electrobun: the template, the Hutch toolchain, developing and building, and which webview engines have run it.'
---

# Gesso on Electrobun

This page takes a desktop project from nothing to a native window and a build you can ship. [Desktop windows](/structure/desktop-windows) explains the arrangement it creates: the application layer in Electrobun's main process, and a webview per window running the same render worker as on the web. What follows comes from a fresh scaffold opened on Linux (WebKitGTK) on 2026-09-16, from Gesso apps that have run on an Apple-silicon Mac (WKWebView) since 2026-11-09, and from `pnpm check:desktop` opening the scaffold on GitHub's macOS (Apple silicon), Windows and Ubuntu runners since 2026-12-21.

## Scaffolding

```bash
pnpm create gesso-app my-app --template electrobun
```

The project depends on `gesso-core`, `gesso-framework`, `gesso-components`, `gesso-electrobun` and `gesso-vite-plugin` by version range. Run the command inside a Gesso checkout with `--local` to pack those five from the working tree into the project's `vendor/` instead. It writes:

```text
electrobun.config.ts              what Electrobun builds: the main process entry, the assets to copy
hutch.config.ts                   what `hutch run <script>` does, and which Electrobun to fetch
vite.config.ts                    the window's assets, with one alias list for the projected SDK
tsconfig.json                     extends the projected SDK's config; bundler resolution; the two JSX lines
src/shared/Counter.ts             the channel both processes import
src/shared/channels.described.ts  the channel described for AI agents, written by `hutch run channels`
src/shared/rpc.ts                 the one RPC message both sides exchange
src/main/index.ts                 the main process: the state and the windows
src/view/main.ts                  a window's main thread: the bridge, then mount
src/view/render.worker.ts         the render worker: the root component and its channels
src/render/App.tsx                the screen
vendor/                           the packed packages, with --local only
```

The screen is an ordinary component. It shows a count the main process holds, a button that opens a second window, and a **Dark** switch that changes the appearance of every window. Its root sets `theme` from the appearance the shell reports: the framework carries the appearance, and without that line the switch would change nothing on screen.

## The toolchain

Electrobun 2.x does not come from a package manager. A launcher called **Hutch** downloads the runtime and SDK into `~/.hutch` (or `$HUTCH_HOME`) and puts a devkit into the project at `.hutch/devkit`, where `vite.config.ts` and `tsconfig.json` read `electrobun/main` and `electrobun/view`. The npm package `electrobun` only bootstraps the launcher:

```bash
npx electrobun@2.0.8 --help
# leaves the launcher at ~/.hutch/npm/electrobun/2.0.8/<platform>/bin/hutch
```

Two lines in `hutch.config.ts` exist because the first fresh scaffold needed them, and each is commented there:

- **`packageManager: 'npm'`**: Hutch's own resolver reads a relative `file:` override against the package that asked, not the project, and fails on the vendored packages. npm resolves it from the project.
- **`// @hutch cli=0.31.0`** on the first line pins the launcher to the one Electrobun 2.0.8 pairs with. Without it `hutch run` takes the newest launcher, and under Electrobun 2.0.1 the newest one (0.26.0) failed the distributable build, because it expected a `cottontail-core` binary that release's Cottontail did not ship.

## The runtime

The main process runs on Bun, Electrobun's default. A project scaffolded with Gesso 0.13 or earlier runs on Cottontail, a smaller runtime that Electrobun calls experimental. To move one, change `electrobun.config.ts`; nothing in the application's own code changes:

```ts
build: {
  mainProcess: 'bun', // was 'cottontail'
  bun: { entrypoint: 'src/main/index.ts' } // was `cottontail: { … }`
}
```

`gesso-electrobun` runs on either. `pnpm check:desktop` opens the window on Bun.

## Developing

```bash
cd my-app
hutch install       # npm underneath: the vendored packages and Vite
hutch run dev       # prepare, build the window's assets, open the window, watch
```

Every script starts with `hutch electrobun prepare`, which writes `.hutch/devkit`; neither config can load before it exists. Then `gesso-channels` describes the contracts, Vite builds the window's assets into `dist/`, Electrobun copies them into the bundle under `views/mainview/` and bundles `src/main/index.ts`, and the launcher starts. `hutch run start` is the same without the watch. `hutch run dev:hmr` serves the assets from Vite's dev server instead, so a saved component reloads the webview without a native rebuild.

- **`Alt+Shift+D` opens [the devtools panel](/tooling/the-devtools-panel#in-a-desktop-window) in the window**, as the button in its corner does, under `hutch run dev` and `hutch run start`. A build made with `hutch run build` has none of it.
- **The window's console reaches your terminal.** The main process prints what a component or `src/view/main.ts` logs as `[webview:1] [console.log] …`.
- **On Linux the window is an X11 client**, so on a Wayland desktop it runs under XWayland. A tiling compositor ignores the `frame` size you asked for; floated and resized, the canvas follows.

### A blank window on Wayland with an NVIDIA GPU

On the machine the scaffold was opened on (Hyprland, an RTX 4070, WebKitGTK 2.52.6), the first window was a blank surface and the log said `Failed to create GBM buffer`. That is WebKitGTK's DMA-BUF renderer failing under XWayland, and its standard switch fixes it:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 hutch run dev
```

Set it in the launch environment; the webview reads it as it starts, so setting it from the main process is too late. The scaffold does not set it, because it turns off an accelerated path on machines that do not need it.

## Building

```bash
hutch run typecheck   # prepare, check channels.described.ts is current, then tsc --noEmit
hutch run build       # prepare, gesso-channels, vite build, electrobun build --env=stable
```

A distributable lands in `build/stable-<platform>/<name>/`: a `launcher` binary and a compressed archive under `Resources/` that it unpacks on first run. The development build in `build/dev-<platform>/` leaves its files loose.

`bundleCEF` is off for every platform in `electrobun.config.ts`, so a window is the platform's own webview. Bundling CEF would add Chromium, and WebGPU with it, at a large size. Where there is no `navigator.gpu`, the renderer's `auto` choice resolves to Canvas2D without being told; see [Canvas2D and WebGPU](/rendering/canvas2d-and-webgpu).

## Shipping

The scaffold's `RELEASING.md` and `.github/workflows/release.yml` take a tag `v<version>` to a draft GitHub Release with an installer for each of five platforms: a DMG for Apple silicon Macs, a setup zip for each kind of Windows machine, and a self-extracting installer for each kind of Linux machine. The macOS builds are signed with your Developer ID and notarized, and the Windows builds are signed through Azure Artifact Signing, when the repository's Actions secrets and variables carry those credentials. Without them the builds are unsigned and a tag refuses to publish them, unless the `ALLOW_UNSIGNED` variable names that system (`windows` or `macos`, or `1` for both).

A released build keeps itself current with `keepUpToDate`:

```ts
import { Updater, Utils } from 'electrobun/main';
import { keepUpToDate, messageBoxRestart } from 'gesso-electrobun/desktop';

keepUpToDate(Updater, { ask: messageBoxRestart(Utils.showMessageBox, 'Juniper Stock') });
```

Shortly after launch and every six hours, it asks the release host for something newer on the build's channel, downloads it in the background, and then asks the person whether to restart into it, with Later as the default. Pass `verify` to refuse a download before anyone is asked; the template uses it on a Mac to refuse an update not signed by the build's own Apple team. A development build, or one made without a release url, never looks. The workflow has not yet made a real release, and `RELEASING.md` lists what is still a guess.

## What works on which engine

Electrobun's window is WebKitGTK on Linux, WKWebView on macOS and WebView2 (Chromium) on Windows.

| What                                                              | WebKitGTK (Linux)                         | WKWebView (macOS)                                    | WebView2 (Windows)                           |
| ----------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------- | -------------------------------------------- |
| A module worker loads from `views://`                             | yes                                       | yes                                                  | yes                                          |
| `OffscreenCanvas` transfers and the render worker paints          | yes                                       | yes                                                  | yes                                          |
| A channel replicates from the main process                        | yes                                       | yes                                                  | yes                                          |
| A press crosses to the main process and the window repaints       | yes                                       | yes                                                  | yes                                          |
| The appearance is pushed to every window and the theme follows    | yes                                       | yes                                                  | yes                                          |
| A second window opens and shows the shared state                  | yes                                       | yes                                                  | opens and paints; the two pictures differ    |
| The window follows a resize                                       | yes                                       | yes                                                  | not run                                      |
| A window whose page is killed draws the same again                | yes                                       | yes                                                  | yes                                          |
| A killed application opens as it was                              | yes                                       | yes                                                  | yes                                          |
| A global shortcut reaches the main process                        | yes, on X11                               | yes                                                  | yes                                          |
| The tray's menu works, and opens a window when none is left       | yes, with a script for a panel            | yes                                                  | yes                                          |
| A window is moved by a title bar its page draws                   | yes, with no window manager               | yes                                                  | yes                                          |
| That bar's Maximize and Restore work                              | not run                                   | a Mac has its own                                    | yes                                          |
| A count goes on the application's icon                            | yes, with a script for a panel            | yes, in the Dock                                     | yes, in the taskbar                          |
| A saved file is shown in its folder                               | yes, with a script for a file manager     | its folder opens in Finder                           | its folder opens in File Explorer            |
| `prefers-color-scheme` from the webview is trustworthy            | no: it follows the GTK theme only         | reported light; not compared with the system         | reported light; not compared with the system |
| The desktop's own light or dark is followed (`systemColorScheme`) | read from the portal; not run in a window | not run                                              | not run                                      |
| WebGPU                                                            | no `navigator.gpu`; Canvas2D is used      | `navigator.gpu` is there on Apple silicon; not tried | `navigator.gpu` is there; not tried          |

The Linux column is a person's machine, and every row of it that `pnpm check:desktop` checks has since passed on CI too: an Ubuntu 26.04 runner with WebKitGTK 2.52.6, in a window on Xvfb with no GPU. The macOS and Windows columns are `pnpm check:desktop` on CI runners, whose presses are pointer events dispatched from inside the page (see below), plus, for the resize on macOS, apps in daily use. The check also compares the two windows' pictures, and reports the answer without judging it. In the runs of 25 December 2026 they were identical on macOS and, in all but one run, on Linux, which is the shared state shown. On Windows they differed every time, and nobody has looked into why. The Linux runner's webview reported `prefers-color-scheme: light` and no `navigator.gpu`.

### Frame rate

**A window draws at its display's own rate.** WebKit holds a page near 60 frames a second on any display, on macOS and on Linux, so `createDesktopApp` turns that off in every window as its page loads. It needs `ffi`, the `bun:ffi` module, which the scaffold passes; there is nothing else to turn on. WebView2 follows the display by itself.

`measureFrameRate` counts what a window reaches, from its main thread:

```ts
import { measureFrameRate } from 'gesso-electrobun/view';

measureFrameRate().then(rate => console.log(`${rate} frames a second`));
```

- **NVIDIA's own driver on Linux still gives 60.** WebKitGTK asks the driver when the display refreshes, that one does not answer, and WebKit counts to 60 by itself. Nothing in Gesso changes that yet.
- **A frame has to fit.** At 165 Hz there are 6 ms between refreshes, and a screen whose frames typically take more than three quarters of that is drawn on every second one. [Frames and phases](/tooling/frames-and-phases) shows where the time goes.
- **What has been measured.** 120 a second on a Mac, in Mockz. On Linux the setting is checked in a window on every change, on a virtual display that refreshes 60 times a second, so no rate above 60 has been seen there yet.

### What macOS adds

WKWebView needs a call from the main process, given `bun:ffi` once the page has loaded:

```ts
import * as ffi from 'bun:ffi';
import { keepRunningWhenCovered } from 'gesso-electrobun/desktop';

window.webview.on('dom-ready', () => {
  const why = keepRunningWhenCovered(window.webview.ptr, ffi);
  if (why !== null) console.warn(why);
});
```

- **`keepRunningWhenCovered`.** WebKit treats a window that another app fully covers as hidden and stops its page about four minutes in, so an AI agent working the app gets no answer. This turns occlusion detection off for the web view. A minimized window, or an app hidden with ⌘H, still stops.
- **The title bar** keeps the system's appearance unless told; [the platform in a desktop window](/structure/desktop-platform#the-appearance) shows how `createDesktopApp` draws it in the page's.

A Mac app also needs an **Edit** menu for ⌘C and ⌘V to reach a text field: [menus](/structure/desktop-platform#menus).

### What Windows adds

WebView2, which is Chromium, slows a hidden page's timers to one a second, stops its frames, and counts a window another window covers as hidden. `keepWebView2Running` sets `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` to Electrobun's own arguments with Chromium's switches for a hidden page added (the variable replaces the arguments Electrobun gives, so it carries them). Call it before the first window is made, given `bun:ffi`; it does nothing on macOS and Linux, and leaves a value the person set:

```ts
import * as ffi from 'bun:ffi';
import { keepWebView2Running } from 'gesso-electrobun/desktop';

const why = keepWebView2Running(ffi);
if (why !== null) console.warn(why);
// then: new BrowserWindow(...)
```

It has not been run on a Windows computer yet.

## What has not been checked

- **No release has been signed, notarized or updated yet.** The pipeline follows Electrobun's documentation; the first tagged release is its test.
- **No person has used the scaffold on Windows or macOS.** What those columns say comes from a check on CI runners, whose only real pointer is the one that drags the drawn title bar. Windows on ARM has not run it.
- **WebGPU was not tried on either.** The Apple silicon and Windows webviews expose `navigator.gpu`, but the scaffold draws with Canvas2D and the runners have no GPU.
- **No person pressed the scaffold's buttons on Linux.** The presses were pointer events dispatched to the canvas from inside the page, at the boxes the accessibility mirror reported. On 2026-09-16, keyboard activation with Tab and Space did not reach the button in the scaffold's window. On 2026-12-21 the same page, without Electrobun, was driven in WebKitGTK 2.52.6 with real GDK key events, and Tab, Space, Enter and Shift+Tab all reached the buttons (`pnpm check:a11y:webkitgtk`). The framework has changed since September; whether the scaffold's own window now passes, or whether Electrobun's window keeps the keyboard from the web view, is unchecked until the window is opened again.
- **The accessibility mirror did not follow a resize, on 2026-09-16.** After the window was resized, its boxes still described the old layout. On 2026-12-21, in WebKitGTK 2.52.6 without Electrobun, a window dragged narrower and then wider had its mirror and AT-SPI's rectangles follow every time (`pnpm check:a11y:webkitgtk`), so what remains to check is Electrobun's window itself.

## Checking the template

`pnpm check:scaffold:electrobun` scaffolds the template into a temporary directory, runs `hutch install` and `hutch run typecheck`, builds the development bundle and reads it, and builds the distributable. It asserts what the template has to keep: the worker written where Vite can see it, the SDK alias, the two JSX lines, the Hutch pin and the npm selection. It needs Hutch (from `HUTCH`, the path, or the bootstrap's cache) and downloads nothing itself. It cannot open a window; nothing headless can.

`pnpm check:desktop` goes on to the window, on a machine with a desktop session. It writes a small probe into the scaffold's page, opens it with `hutch electrobun dev`, and checks what the page reports: a module worker, the canvas painted by the render worker, a command sent over MCP repainting the window, a press on **Count** reaching the main process, a press on **New window** opening a second window that paints, and `setDark`, to the opposite of the current appearance, repainting both. It checks that WebKit's limit on the frame rate is off, and prints the rate the window draws at. It saves a file through the system's save dialog, kills the process a window's page runs in and checks that the window draws the same picture again at the same route. Then it moves a window, kills the app, and checks that the next launch opens the window where it was, at its route, with the same count and picture. It opens the devtools in that window with their key and closes them again. Then it presses a global shortcut and chooses from a tray menu, both from outside the app. It opens a window whose page draws its title bar, drags the window by it with the real pointer, presses a button in the bar, and on Windows maximizes and restores the window from it. It puts a count on the app's icon and shows the saved file in its folder. Last, it closes every window, opens one again from the tray, and quits from it, leaving nothing to restore. It prints the webview's `prefers-color-scheme` and whether it has `navigator.gpu` without judging either, and does not resize a window by hand. CI runs it on macOS (Apple silicon and Intel), Windows and Ubuntu runners, the last in a window on Xvfb with `WEBKIT_DISABLE_DMABUF_RENDERER=1`, because a machine with no GPU has no GBM device for WebKitGTK's DMA-BUF renderer. The WKWebView and WebView2 columns above come from it, and it checks the Linux column on every change.

## Next

[Agents and MCP](/structure/agents-and-mcp): hand the application you just built to an AI agent.
