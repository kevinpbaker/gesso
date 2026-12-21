---
'gesso-core': patch
---

A sticky box the page holds no longer sinks while the page scrolls its container. The worker moved its layer by each change in its sticky shift, as it moves a layer whose node the layout moved, and the page shifted it again: the header of a list scrolled on the page sank as far as the list scrolled until the worker next drew it.
