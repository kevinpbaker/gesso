---
'gesso-core': patch
'gesso-framework': patch
---

A press says when it was made. `UiPointerEvent.at`, of a PointerDown, is the time of the press on the thread's `performance.now()` clock, in the page and in a render worker. A busy thread hears a press after what was under it has moved, and a listener can now tell what the press was aimed at.
