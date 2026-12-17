---
'gesso-core': patch
---

A few layouts no longer keep an old position or size after a change. A text in a box that kept its size stayed wrapped at the old width when the window widened. A container sized by its content kept its old size when something changed inside an item with a percentage size or stretched across it, and so did an item with both a `height` (or `width`) and a smaller `flexBasis`. Each now ends up where the same tree does when it is laid out from the start.
