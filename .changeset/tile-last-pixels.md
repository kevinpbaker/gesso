---
'gesso-core': patch
---

A border that reached only the last four pixels of a surface's tile was not drawn there. A tile is drawn four pixels in from its canvas's edge, and whether anything paints on it was measured from the canvas's edge, so the tile was let go as blank. An outline in an app that draws its marks over a page-panned board lost its top edge or part of its sides, by where the board stood.
