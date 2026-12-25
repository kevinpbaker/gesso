---
'gesso-electrobun': minor
---

Desktop windows draw at their display's own rate on macOS and Linux. WebKit holds a page near 60 frames a second whatever the display, and `createDesktopApp` now turns that off for every window as its page loads. There is nothing to turn on: an application that passes `ffi`, as the Electrobun template does, has it already, and can drop its own call to `drawAtDisplayRate`. Linux with NVIDIA's own driver still draws at 60, because WebKitGTK gets no refreshes from that driver to follow.

`measureFrameRate()` in `gesso-electrobun/view` counts the frames a second a window reaches. `followDisplayRate(ffi)` in `gesso-electrobun/desktop` is for an application that does not use `createDesktopApp`.

`drawAtDisplayRate` lets go of the web view once it is done, where it held on to it for as long as the application ran.
