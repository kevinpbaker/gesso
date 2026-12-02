---
'gesso-components': patch
---

`canvasEditing` paints its overlay again only when the zoom scale changes, not on every frame of a scroll. The overlay followed the canvas's screen box, which a scroll moves on every frame, and drew the same overlay each time.
