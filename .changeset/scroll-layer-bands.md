---
'gesso-core': minor
---

A scroll layer for a container that scrolls vertically is taller than the viewport by a band above and below it, each a quarter of the viewport's height (`SCROLL_LAYER_OVERSCAN`). The bands are painted between frames, in `Canvas2DRenderer.prepareAhead`, a few rows a walk, on the side the last scroll was heading first. A frame copies only the viewport onto the surface, so a scroll whose strip a band already holds paints nothing. Before, each frame painted the strip it uncovered: 55 to 65 ms over a scroll down a long Calcwright sheet, most of it text drawn and pictures copied the first time each came into view. Now that is 0 to 1.3 ms, and the render time of the pass went from 190–237 ms to 119–129 ms. The new `Canvas2DRendererOptions.scrollLayerOverscan` sets the band height; 0 gives a layer no bands.
