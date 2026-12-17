---
'gesso-framework': patch
---

All the tokens a component takes from a `themeTokenCell` with `select` are read under one subscription to the cell, in the order they were bound, and not one each. `select` says what it said. A `Button`, which binds eight, goes from 71.9 to 53.2 KB.
