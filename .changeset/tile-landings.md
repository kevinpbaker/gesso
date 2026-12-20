---
'gesso-core': minor
'gesso-framework': patch
---

Land a lift in a surface's content among its tiles. The worker draws its landing picture cut by the content's clips, on the tiles' grid at their level, its corner a multiple of eight of their pixels from the content's origin (`SurfaceLiftUpdate.landingTile`), and the page shows it at rest over the tiles that leave it out, through the same WebGL sampling as a tile, mipmaps included. Drawn by the page's 2D canvas, a screen's corners landed up to 42 levels from the tiles at a MacBook's size. While a lift in a surface plays, the page draws it on the surfaces' frames, so the frame it lands on shows its landing there and not on the lift canvas.
