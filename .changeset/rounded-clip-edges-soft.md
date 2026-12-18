---
'gesso-core': patch
---

A rounded overflow clip (`borderRadius` with `overflow` `hidden` or `scroll`) has a smooth edge in Canvas2D wherever Chrome would cut it hard: the tiles, kept rasters, opacity groups and scroll layers the renderer draws on the CPU, and the frame itself without a GPU, as in headless Chrome. A circle cut from a child showed 2 colours on its edge beside the 164 of the same circle filled; it now shows 143, within 8 levels of the filled one. The renderer asks each kind of canvas once whether it clips hard; where it does, it clips by the rectangle and blends each corner by the clip's coverage (`CoveredClip.ts`). WebKit, and Chrome's GPU canvases, keep the clip as it was. `pnpm check:clip-edges` checks the pixels in Chrome.
