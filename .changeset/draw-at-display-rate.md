---
'gesso-electrobun': patch
---

`drawAtDisplayRate(window.webview.ptr, ffi)` from `gesso-electrobun/desktop` lets a window's page draw at the display's own rate on macOS. WebKit holds a page near 60 frames a second even on a 120 Hz display, so a Gesso app's scrolling, zooming and dragging moved at half the screen's rate there. It turns WebKit's `PreferPageRenderingUpdatesNear60FPSEnabled` flag off in the web view's preferences, through `bun:ffi`, which the caller passes, and says why when it cannot.
