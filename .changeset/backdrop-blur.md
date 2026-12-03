---
'gesso-core': patch
---

New `backdropBlur` prop: what is behind a node is blurred inside the node's box, as CSS's `backdrop-filter: blur()` does, for frosted panels and bars. `blur` still blurs the node itself. Canvas2D draws it where the context supports `filter`. WebGPU, and Canvas2D inside an opacity group, a scroll layer or a raster, draw the node without the blur.
