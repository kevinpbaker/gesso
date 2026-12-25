---
'gesso-electrobun': patch
'create-gesso-app': patch
---

A desktop window closed from its title bar is noticed. Only `handle.close()` was, so a window the person closed stayed in `windows` and `windowCount`, its channels went on being served, menu clicks and deep links could go to it, and `onLastWindowClosed` never fired. What `open` returns takes two more functions, `onClosed` and `onFocused`, and the Electrobun template passes both. In an app you already have, add them beside `close`:

```ts
onClosed: closed => window.on('close', closed),
onFocused: focused => window.on('focus', focused)
```
