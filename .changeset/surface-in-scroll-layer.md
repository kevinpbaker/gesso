---
'gesso-core': patch
---

A scroll view that the page scrolls, inside one that the render worker scrolls, turned into a hole a moment after it opened. The outer view's scroll layer was prepared between frames, and its walk sent the page the inner view's place in the layer as its place on the screen. A scroll view that holds such a view now gets no scroll layer, and a view met in a layer's walk is drawn there and opened by the next frame.
