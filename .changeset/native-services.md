---
'gesso-framework': patch
'gesso-electrobun': patch
---

Add `NativeService`: file pickers, the clipboard, notifications, menus and deep links, asked for the same way in a browser tab and in a desktop window. A tab answers with the web's own APIs; an Electrobun window answers with the operating system's when the shell is given `native: bridge.native` and `createDesktopApp` is given `native: electrobunNative({ Utils, ApplicationMenu, ContextMenu, events, readFile })`. `capabilities` says what the host cannot do (a browser and Linux have no menu bar, a browser gives no paths), and `menu` with `activate` let an app draw its own menu bar from the same source. `createDesktopApp` sends menu clicks and deep links to the front window (`setFrontWindow`), and keeps a deep link that arrives before any window is listening.
