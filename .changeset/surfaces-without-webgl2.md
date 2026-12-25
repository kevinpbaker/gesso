---
'gesso-framework': patch
---

A page with no WebGL2 context (a browser with no GPU or a blocklisted one, which Chrome no longer backs with software WebGL) now shows the views it would have scrolled itself. The surface host tells the render worker it cannot show surfaces (`SurfacesUnavailableMessage`), the worker draws every `pageScroll` view and motion on its own canvas as it does with no page, and the page takes no wheel for a surface sent before the worker heard. Before, each such view was a hole in the worker's canvas that nothing filled: Calcwright's command search showed its list as a blank box in headless Chrome.
