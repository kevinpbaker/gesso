---
'gesso-core': patch
'gesso-framework': patch
---

`renderFrame` takes `pace: 'fast'` and `output: 'bitmap'`, for a worker that draws many frames one after another. A fast frame does not sleep 16 ms between frames: it goes on once the thread's other tasks have run, and while only pictures are on their way it sleeps until one lands. With `output: 'bitmap'` the frame hands back its pixels as an `ImageBitmap` in `bitmap` and skips the PNG encode. `nextMediaLoad()` in `gesso-core` settles when the next picture in the thread lands.
