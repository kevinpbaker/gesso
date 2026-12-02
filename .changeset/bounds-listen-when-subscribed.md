---
'gesso-core': minor
'gesso-framework': patch
---

A `ctx.bounds()` cell listens to layout only while something subscribes to it: a binding, a `computed`, a `ctx.effect` or a `pipe`. A cell read only with `.value`, in a pointer handler, asks the layout for the box when it is read. Every layout listener costs a box read on every frame of every scroll, and a Calcwright worksheet with a bounds cell on each of a few hundred regions spent 3 to 5 ms of its worst scroll frames telling them. `UiModifierHost.onLayout` now returns a function that removes the listener before detach, which is what lets the cell stop.
