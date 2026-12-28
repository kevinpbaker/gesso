---
'gesso-core': patch
---

A board that zooms draws nothing on the app's own canvas for the pictures in it. A `paint` or `path` stretched while the zoom moved counted as drawn there, so every frame of the zoom handed that whole canvas to the page, 6 to 10 ms each in WebKit.
