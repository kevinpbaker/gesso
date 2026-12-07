---
'gesso-core': patch
'gesso-framework': patch
---

A box on a surface that only moves, scales or fades `rasterize` subtrees no longer paints its tiles again on every frame. A box that paints nothing itself and holds only layers now moves them as layers do: the page places the pictures it already holds, and the tiles under the box are painted once, on the first frame it holds still. Before, the board's names in a design tool, each a box scaling a kept picture, painted the tiles under them and sent them to the page on every step of an ease, and a step took longer than a frame.

A transform under a surface's content now sends the boxes a pointer can land on again only for the `surfaceHover` subtrees under it, not for every one on the surface. A name scaled beside a frame sent the boxes of every mock on the board again.

A layer now carries the opacity of the boxes above it. `SurfaceLayerUpdate.opacity` says how opaque the page draws the layer, and `SurfaceHost` applies it, so a fade on a box above a kept picture is a number sent to the page, not the picture drawn again. A layer under a box faded to nothing, or hidden, is sent at no opacity. Before, the page drew a layer at full opacity whatever the boxes above it said.
