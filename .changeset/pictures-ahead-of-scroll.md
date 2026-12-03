---
'gesso-core': minor
'gesso-framework': minor
---

Pictures are made ahead of a scroll. After each frame, in the gap before the next, the runtime has the Canvas2D renderer record and rasterise the `paint` nodes within a screen of the view that have not been drawn yet, nearest first, for at most 4 ms a turn (`UiRenderer.prepareAhead`, `PaintPictureCache.prepare`). The frame a plot or a drawing scrolls into view in then copies a bitmap instead of running its painter, which on a long Calcwright worksheet was 1.5 to 2.5 ms of each such frame. `LayoutEngine.allPaintNodes` lists the laid-out `paint` nodes, and `LayoutReader` gains the optional `allPaintNodes` and `screenBox` a renderer reads them through.
