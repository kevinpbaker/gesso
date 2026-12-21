---
'gesso-framework': patch
---

The page now draws motion lifts on the GPU, on a WebGL canvas of their own: each picture is a texture, uploaded once, and a frame draws a few quads. WebKit draws a 2D canvas on the processor, in its GPU process, where the surfaces' WebGL work waited behind it: a tray sliding in over Play dropped a frame in four. Rounded corners are still cut by the same masks, faded groups are drawn together before they fade, and a lift's landing picture is uploaded while it moves rather than on the frame it lands. Lifts drawn from display lists stay on the 2D canvas, over the GPU's, and the 2D canvas draws every lift when a picture lies over a list.
