# gesso-electrobun

Run a Gesso application in an [Electrobun](https://electrobun.dev) window, with its stores in the main process.

```bash
npm install gesso-core gesso-framework gesso-electrobun rxjs
```

The scaffold writes a working project for you:

```bash
npm create gesso-app my-app -- --template electrobun
```

## The arrangement

The application layer is a **process** rather than a worker. State lives in the main process and every window replicates it, so two windows agree because they are replicas of the same channels, not because anything synchronises them.

```ts
// the main process
import { createDesktopApp } from 'gesso-electrobun/desktop';

createDesktopApp({ channels: [{ token: Notes, source }] }).open('/');
```

## Entry points

- `gesso-electrobun` -- the shared vocabulary, including the frame protocol
- `gesso-electrobun/main` -- the main process side
- `gesso-electrobun/view` -- inside a window
- `gesso-electrobun/title-bar` -- `WindowTitleBar`, a title bar your page draws, with the window's buttons on Windows and Linux
- `gesso-electrobun/desktop` -- `createDesktopApp` (whose windows draw at their display's own rate, not WebKit's 60), `windowsChannel`, the agent server, `keepRunningWhenCovered` (a covered window keeps running on macOS), `desktopTray` and `globalShortcuts` (an icon in the menu bar or notification area, and keys that work in any application), `showBadge` and `showInFolder` (a count on the application's icon, and a file shown in Finder, File Explorer or a Linux desktop's own), `keepUpToDate` (a released build downloads its next release and asks before restarting into it) and `rememberSession` (after a crash, the next run opens the windows the last one had)

## What is checked, and what is not

CI opens a window from a fresh scaffold on **WebKitGTK** (Linux), **WKWebView** (macOS, Apple silicon and Intel) and **WebView2** (Windows) for every change, with the counter pressed, the appearance flipped, a second window opened, and then the page and the application each killed and brought back.

Those presses are sent from inside the page. **No person has used the scaffold on Windows or macOS**, and Windows on ARM has not run it. [What works on which engine](https://gesso-docs.vercel.app/structure/gesso-on-electrobun#what-works-on-which-engine) has the rest, row by row.

## Documentation

[Gesso on Electrobun](https://gesso-docs.vercel.app/structure/gesso-on-electrobun) | [Desktop windows](https://gesso-docs.vercel.app/structure/desktop-windows)

MIT (c) Kevin Baker
