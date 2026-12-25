---
'gesso-core': patch
---

A video counts as a load on its way until its first frame is on its surface, as a picture does until it lands. `renderFrame` waits for it and names it if it gives up, so a frame drawn off screen under load no longer shows a video's empty box. The new `trackMediaLoad` counts such a load for a node.
