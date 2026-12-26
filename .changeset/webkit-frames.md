---
'gesso-core': patch
'gesso-framework': patch
---

Typing, and anything else that draws a frame, is quicker in WebKit where there is no graphics card behind it, as in a Linux desktop window without one. Taking each frame off the GPU there took 45 ms for a window of 880 by 840, and takes 2 now that such a browser draws on the processor. The render worker finds out which is quicker before its first frame. Safari on a Mac is as it was.
