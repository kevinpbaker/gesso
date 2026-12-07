---
'gesso-core': patch
---

`engine.explain(node)` no longer throws for a node whose declared value holds a live subscription. A toast or popover, whose `provide` `overlayEnvironment` overrides, made an inspection fail with "Converting circular structure to JSON". A stream the element declared is said as "a bound value", and a value JSON cannot print is said as what it is ("3 values").
