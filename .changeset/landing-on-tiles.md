---
'gesso-core': patch
---

Draw where a motion lift in a surface lands one tile at a time, on a canvas the size of a tile's with its margins, as the tiles it is handed to are drawn. Skia smooths a row of a path in pieces split wherever any of its edges starts or ends in that row, and a canvas's edge cuts the paths that cross it, so a rounded corner drawn on one canvas of its own could land up to 48 levels from the same corner on the tiles: in Play, one pixel of a pushed screen's card, every push. A node drawn at rest is now also culled at rest, not where its motion starts.
