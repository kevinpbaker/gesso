---
'gesso-core': minor
'gesso-framework': patch
---

Scroll layers are built ahead of a container's first scroll. A container got a layer only after scrolling for `SCROLL_LAYER_SETTLE_FRAMES` frames running, so the first frames of its first scroll drew its whole viewport directly and then drew it again into the new layer: 4 to 8 ms each on a long Calcwright sheet, where later frames of a scroll take 1 or 2. Now `Canvas2DRenderer.prepareAhead`, in the gap after a frame, builds the layer of each scroll container that frame drew directly and that has something to scroll, largest first, while the layers waiting together cover no more than the surface. The first scroll then copies the layer and paints only the strip it exposed. A container whose layers built ahead are dropped unused three times gets no more until a scroll has used a layer there. The runtime now asks for the turn after every frame, not only when the tree has `paint` nodes.
