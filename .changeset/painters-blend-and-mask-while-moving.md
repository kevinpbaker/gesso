---
'gesso-core': patch
---

A painted node that changes every frame draws the same picture as one that holds still. While it was changing, its blend modes were dropped and a masked layer (an SVG `<mask>`, a drop shadow) could come out cut off or missing, unless the node was at the window's top left. Both came right again when it stopped.
