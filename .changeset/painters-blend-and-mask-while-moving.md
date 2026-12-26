---
'gesso-core': patch
---

A painted node that changes every frame keeps its blend modes and its masked layers. While it was changing, `blend` did nothing and a masked layer (an SVG `<mask>`, a drop shadow) could come out cut off or missing, unless the node was at the window's top left. Both came right again when it stopped.
