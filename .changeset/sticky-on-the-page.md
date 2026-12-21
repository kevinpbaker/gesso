---
'gesso-core': minor
'gesso-framework': minor
---

A `position: sticky` box no longer keeps the scroll view it sticks in on the render worker. The worker sends it to the page as a layer of its own, with how it sticks (`SurfaceLayerUpdate.stick`), and the page holds it where it sticks as it scrolls, over the tiles. A scroll view with a sticky header, such as a product grid, now scrolls on the page at once. New in gesso-core: `LayoutEngine.stickyTerms`, `stickyShift`, the `StickyTerm`, `StickyTerms` and `SurfaceStick` types, and `overflowsForScrollbar` exported.

Also:

- A scroll view in the content of another the page scrolls is drawn in that one's tiles. The page placed its box where the worker last put it, so the outer camera left it behind.
- A scroll view in a box drawn as a picture (`rasterize`) stays on the worker. Its picture outlives it, and a surface was a hole in it.
- A runtime that no page shows (`renderFrame`, with no `onSurfaces`) makes no scroll view a surface. A picture drawn off screen had an empty hole where each one was.
- A scroll view whose content passes its box by less than half a pixel no longer counts as one with room to scroll. A rounding error kept a whole page on the worker.
- The page draws a surface whole on every pixel a clip of it touches, and the worker clears its box on whole device pixels. Where the two smoothed edges met, what lay under the surface showed through as a dashed line.
