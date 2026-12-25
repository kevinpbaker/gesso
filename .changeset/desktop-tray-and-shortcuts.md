---
'gesso-electrobun': minor
---

A desktop app can have a tray icon, and shortcuts that work whatever application is in front.

`desktopTray({ Tray, ffi, title, image, icon, menu, onAction })` puts an icon in the macOS menu bar, the Windows notification area or a Linux panel, with a menu that can be an observable. `tray.shown` says whether the person can see it, which a Linux desktop may not allow, so an app does not close its last window into a tray that is not there. On Windows it also puts right a fault of Electrobun 2.0.8, whose tray menu opens there and does nothing (blackboardsh/electrobun#649).

`globalShortcuts({ GlobalShortcut })` sets a shortcut by name, so the person can choose its keys, and answers why when one is refused. It reads the keys before Electrobun does: there, `Cntrl+L` would take a bare L from every application, and on Linux a key it does not know can end the app.

`app.show()` brings the window the person last used to the front, or opens one when there is none. Give the transport your `open` returns a `show` for it. An app that goes on with no window also needs `runtime: { exitOnLastWindowClosed: false }` in `electrobun.config.ts`:

```ts
import * as ffi from 'bun:ffi';
import { GlobalShortcut, Tray } from 'electrobun/main';
import { desktopTray, globalShortcuts } from 'gesso-electrobun/desktop';

const tray = desktopTray({
  Tray,
  ffi,
  title: 'Juniper Stock',
  image: 'views://assets/tray.png',
  icon: 'views://assets/tray.ico', // Windows
  menu: [
    { label: 'Open Juniper Stock', action: 'open' },
    { label: 'Quit', action: 'quit' }
  ],
  onAction: action => (action === 'open' ? app.show() : process.exit(0))
});

const why = globalShortcuts({ GlobalShortcut }).set('open', 'CommandOrControl+Shift+Space', () => app.show());
if (why !== null) console.warn(`No shortcut opens the window: ${why}`);
```
