---
'gesso-framework': patch
---

A wheel or a pinch over a dialog, a popover or a menu drawn over a camera surface is the overlay's, not the surface's. The page pans and zooms a surface such as a design tool's board on its own, and it hit-tested the wheel against the surface's box alone, so a scroll in a dialog over the board moved the board under it. The runtime now sends what the overlay layers cover with the surfaces (`SurfaceShellUpdate.covers`), and the page leaves a wheel or a pinch over them to the worker: it scrolls the dialog, and past the dialog's end it moves nothing. The page's hover outlines stop there too. A page an app draws over its board in the tree covers it too once marked with `IslandService.markLayer`, while it is shown and takes the pointer.
