---
'gesso-framework': patch
---

The elements a screen reader reads stay over the canvas as the window resizes. The resize comes to the window, which is no node, and asking whether it was one of those elements threw, so they kept the size the page opened at.
