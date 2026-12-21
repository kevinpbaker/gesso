---
'gesso-core': patch
---

A node lifted to the page no longer draws on the worker's canvas while it moves, nor on the frame it enters. Its motion's ticks and a node added already lifted had drawn their boxes again, so a tray sliding in over Mockz's Play drew the whole canvas and copied it whole to the page on every frame, 25 to 40 ms of the worker's each. A lift's landing picture is now drawn on the frame after the one that starts it, so the tray starts to move about 12 ms sooner. A lift the walk lets go of where the frame's damage left it out stays on the page until the next frame, which draws the canvas whole.
