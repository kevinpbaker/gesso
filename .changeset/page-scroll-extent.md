---
'gesso-core': patch
---

A `pageScroll` view measures how far it scrolls from what is in its `surfaceContent` box, as a view without `pageScroll` measures it from its own children. Content wider or taller than the box (a row wider than the view) could not be scrolled to before.
