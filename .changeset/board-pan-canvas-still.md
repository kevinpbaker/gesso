---
'gesso-core': patch
---

A pan over a page-drawn surface no longer draws the worker's canvas again when the content's children change under it. A node taken out of a surface's content is judged by the parent it was taken from, so its old place counts as the page's, not the canvas's. A move of layers alone that has held still walks its surface content, not the whole canvas. Mockz's board at fit builds and lets go of frames near the view as the camera moves: the worker sent its whole canvas to the page 40 to 59 times in a two-second pan, which WebKit copied on its main thread and dropped frames for. Now it sends it once or not at all.
