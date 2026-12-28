---
'gesso-core': patch
---

A node turned in depth (`rotateY`, with or without a `perspective`) is drawn only where it reaches. On Canvas2D it was drawn on every tile of the surface it is on, wherever it stood, so a mark spinning in the middle of a screen could have the whole screen painted again about every 120 ms.
