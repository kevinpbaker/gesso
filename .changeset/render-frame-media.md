---
'gesso-framework': patch
---

`renderFrame` takes `media`, the same option a runtime takes: the image resolver, icon rasteriser, SVG reader and video decoder its frame uses. Each frame used to build its own, and so fetched and decoded every picture and SVG file it showed again. A caller that draws many frames, such as a worker drawing every screen of a board, passes the same ones to each, so each file is read once: on a Mockz board that took about a quarter off each frame. They stay the caller's, and the frame does not dispose them.
