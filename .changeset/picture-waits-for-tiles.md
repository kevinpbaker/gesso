---
'gesso-core': patch
'gesso-framework': patch
---

The page shows the picture of a frame that opens a surface only once the worker has no more of that surface's tiles to send (`tilesComing`), for at most 250 ms, not only once the first frame's tiles are up. Shown before, the surface filled in by steps, and the lifts its frame let go of left it blank meanwhile: Mockz's product tray, whose scroll view opens as it lands, flickered.
