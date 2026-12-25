---
'gesso-core': patch
'gesso-framework': patch
---

With `stillFrames`, a `paint` picture whose scale moves is drawn at the scale it lands at on every frame. It was stretched until the scale had held for 120 ms of real time, so a video drawn frame by frame had soft pictures on some frames and not on others, and two exports of it could differ.
