---
'gesso-core': patch
'gesso-framework': patch
---

Draw none of the canvas again on a frame of a page-owned scroll, and send the page no copy of a frame that drew nothing on the canvas. A scroll view whose content the page draws drew its whole box again on every frame of a scroll, and since the page shows the worker's frames each one was copied whole to the page: Mockz's flows view dropped up to 136 frames a scroll on a 120 Hz Mac. Its content is now walked through one pixel for the camera, and such a frame sends its surface changes alone (`UiRenderer.canvasDrawn`).
