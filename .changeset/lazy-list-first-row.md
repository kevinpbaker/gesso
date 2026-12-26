---
'gesso-framework': patch
---

A `LazyList` whose rows are components opens at its first row on a slow machine. When building the page had already taken half a frame, the rows were laid out before they were built, their height was taken as nothing, and the list opened some twenty rows down with no way back up.
