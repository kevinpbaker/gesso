---
'gesso-core': patch
'gesso-framework': patch
---

A change inside a kept subtree (`rasterize`) draws again only the part of it that changed, and a surface sends the page only that part. Typing a character into a design tool's frame used to draw the whole frame again, send all of it to the page, and have the page upload every pixel and remake every mipmap, on each key. Now the cache draws the line being typed, and the page writes that strip into the texture it already holds.

- `RasterCache.beginFrame` takes a `KeptPlacer`. With it, a change under a kept node marks where the changed node paints and, from the layout's moves, where each moved node was and where it is. The next `draw` clears those parts and walks the subtree culled to them, at the scale and fraction the rest was drawn at, so the pixels are the ones a whole draw makes. The whole subtree is still drawn again when its own paint changed, when what an ancestor passes down changed, when a move the layout could not list happened, or when the parts would cover more than half of it. A part drawn again does not count towards drawing a subtree directly because it changes often.
- `KeptRaster.partsSince(version)` gives what a repair drew. A surface's layer whose page copy is one version behind is sent those parts as `region` updates, not the whole layer or its bands.
- `SurfaceHost` keeps a layer's texture storage while pixels of the same size arrive (`texSubImage2D` rather than `texImage2D`). It makes a layer's mipmaps only when the layer is drawn shrunk by more than a quarter of an octave, the first time it is drawn so after its pixels change. Until then the layer is sampled from its own pixels. A layer shown at about its own size, which is how a board shows its frames once a zoom settles, never pays for mipmaps.
- `UNPACK_PREMULTIPLY_ALPHA_WEBGL` stays on. The bitmaps are premultiplied already, and measured on a 1280×800 layer, WebKitGTK 2.54 took the same 3.5 ms with it or without, while Chromium took 0.05 ms with it and 0.16 to 0.34 ms without.
