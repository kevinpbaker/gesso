---
'gesso-core': patch
---

A property written an equal object is compared by value only when the object has at most 16 entries. A long list, a table's rows say, is compared by identity, so a write costs a few dozen reads at most.
