---
'gesso-framework': patch
---

The page's own canvases (the surface compositor's and the lifted motion's) now go after the app's canvas in its host, not before it. They are stacked by z-index, so nothing draws otherwise; but the app's canvas is again the host's first, so an embed's `focus()` and anything that focuses the first canvas in the host focus the app, not a canvas that takes no focus. Since every scroll view became page scrolled, that was every app with one.
