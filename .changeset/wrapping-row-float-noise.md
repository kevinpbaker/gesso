---
'gesso-core': patch
---

A wrapping row exactly as wide as its items, gaps and padding keeps them on one line. Rounding could leave it short by some 1e-14, and the last item then got a line of its own, below the row's height.
