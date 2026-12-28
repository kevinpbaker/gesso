---
'gesso-core': patch
---

A scroll container whose `transform` was taken away kept being hit tested where the transform had drawn it. A press where it stood again passed through it and everything in it, until something laid it out again. Its subtree bounds are now filled in again, as those of any other node are.
