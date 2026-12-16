---
'gesso-core': patch
---

A frame on a surface that cannot be kept, such as one with a playing video, no longer flickers. Each second, such a frame was kept and sent to the page as a layer, then drawn directly on the tiles again. Each time, its layer left the page before the tiles under it were painted with it, and the tiles were cut out before the page had the layer. Either way the frame showed the empty board for a moment. In the Linux app, where a worker frame took about 300 ms, Mockz frames went blank about once a second.

- A layer drawn directly is hidden on the page only once every tile over it in view is painted. Only the tiles where it lies are painted again, not every tile in view.
- A layer kept again stays drawn in the tiles for 250 ms after its pixels are sent, and is cut out of them after that.
- A subtree `RasterCache` cannot keep is tried again after 1 s, then 2, 4 and 8 s, and 8 s from then on. It was tried every second. Once it is kept, the wait goes back to 1 s.
