---
'gesso-electrobun': minor
'create-gesso-app': patch
---

A desktop window with unsaved work can stay open. `createDesktopApp({ beforeClose })` is asked before a window closes, from its title bar, its page's `closeThis` or the new `DesktopWindowHandle.requestClose()`, and before the application quits; it answers true, false, or a promise while the person is asked. Until now the main process heard of a close only once the window had gone.

An application made before this adds two lines for it: `onClosing: closing => window.on('will-close', closing)` to what `open` returns, and `events: Electrobun.events` beside `beforeClose`. A new one has both. Without `beforeClose`, windows close and applications quit as they did.
