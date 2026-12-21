---
'gesso-core': patch
---

A motion lift's picture drawn on the GPU is copied onto a canvas on the processor before the worker sends it. WebKit took 5 to 16 ms to write a GPU-drawn picture of 700 by 1600 device pixels into the page's texture, and a tray sliding in lost its first frame to the two it brought; one on the processor takes 3 to 4 ms, and the copy costs the worker under a millisecond.
