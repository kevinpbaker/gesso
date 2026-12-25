---
'gesso-core': patch
---

While a zoom's new tiles come in, a change is painted on an old level's tile only where that tile still shows: in the view, and under no tile of a newer level. The page draws each pixel from the newest tile that has it, so the rest of an old tile was painted for nothing, and a pinch out and back in left four old levels on the page that each step of the zoom painted whole. What changed on a part that does not show waits, and is painted if that part comes to show. On a board of 90 screens a stepped zoom's longest render-worker frame went from about 310 ms to about 85 ms in Chrome, and from about 480 ms to about 180 ms in WebKitGTK.
