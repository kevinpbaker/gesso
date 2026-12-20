---
'gesso-core': patch
---

A render worker loads the Canvas2D renderer's scroll layers and kept pixels (`rasterize`) after its first frame instead of before it, and draws every scroll container and `rasterize` subtree directly until they are in. A worker that draws one `Text` is 246.4 kB gzipped instead of 254.1 from the sources, and 287.3 instead of 295.1 from the packages.
