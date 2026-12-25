---
'gesso-framework': patch
---

On Linux in WebKitGTK, a change on a surface shows as soon as it is drawn. A web view that composites without the GPU, as Electrobun's do, shows a WebGL canvas one draw late, so the last change before a rest stayed off the screen until something else was drawn: in Mockz, a row's hover showed after about 350 ms. The page now draws once more after the last change.
