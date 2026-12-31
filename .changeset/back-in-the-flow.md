---
'gesso-core': patch
---

A layer that stops being `position: absolute` stays where the layout puts it. When the box it had been placed against later took a new size, or the layer it had been anchored to moved, it was placed again as if it were still out of the flow, often in the corner at 0, 0.
