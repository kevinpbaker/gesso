---
'gesso-framework': patch
---

A scroll view inside a box scaled the same both ways (a frame scaled to fit a stage) is scrolled by the page again, its camera at that scale, so a wheel moves it at once instead of waiting for the render worker. Only a view under a turn, a scale that differs between the two axes, or a transform still moving stays on the worker.
