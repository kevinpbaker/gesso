---
'gesso-electrobun': minor
'create-gesso-app': minor
---

Desktop windows can open where the person left them. `rememberWindows({ file, fs, displays })` in `gesso-electrobun/desktop` keeps each window's position, size and whether it was maximized, by a name you give each kind of window. A window whose display has gone opens on one that is there. The Electrobun template uses it; in an app you already have, it goes around the window that `open` makes:

```ts
const place = memory.place('main', { width: 980, height: 660 });
const window = new BrowserWindow({ frame: place.frame /* … */ });
place.follow(window);
```
