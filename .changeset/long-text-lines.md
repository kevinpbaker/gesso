---
'gesso-core': patch
---

A long text draws only the lines that show. A field holding a whole document drew every line it held for each keystroke, and in a scroll view drew them again for each tile, so typing slowed with the length of the text: in WebKitGTK, at 1,000 lines in a scroll view, drawing a keystroke took about 1.3 seconds and now takes under 60 ms. Fields and `Text` are both drawn this way, in Canvas2D and WebGPU. A text that is turned, or has a `textShadows`, is still drawn whole.
