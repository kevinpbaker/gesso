---
'gesso-core': patch
'gesso-framework': patch
---

A scroll view on a board, or under a box with a `transform`, draws right again now that every scroll view is page scrolled by default. A change inside such a view's content (a picture that loads, a popover that opens) was drawn on the canvas, under the board's tiles, which kept what they held before; it now reaches the tiles as any change in the board's content does. A scroll view under a `transform`, as a frame scaled to fit a stage, is scrolled by the render worker: the page shows a surface upright and moved only by its camera, and drew one there out of place.
