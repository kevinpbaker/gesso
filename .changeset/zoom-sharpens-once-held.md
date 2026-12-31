---
'gesso-core': patch
---

A board that zooms no longer paints its tiles again and again to sharpen the pictures in them while the zoom still moves. A tile painted with a `paint` or `path` stretched was painted again 120 ms later, as soft as before; now that waits until the zoom has held still.
