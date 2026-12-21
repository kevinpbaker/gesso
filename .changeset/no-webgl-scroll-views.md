---
'gesso-framework': patch
---

A page without WebGL 2 (turned off, a blocklisted GPU, headless Firefox) no longer shows a page-scrolled `ScrollView` as a blank hole. The page cannot draw surfaces there, so it now tells the render worker, which scrolls and draws every view on its own canvas, as it did before page scroll became the default.
