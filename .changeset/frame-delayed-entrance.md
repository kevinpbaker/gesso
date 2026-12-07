---
'gesso-framework': patch
---

`renderFrame` draws a delayed entrance where it lands. A screen whose only animation was `motion({ initial, delay })` was drawn with that element missing: its next frame was asked for on a real timer the frame's own clock never saw, so the picture was taken after three quiet frames, before the entrance began. The frame's clock now jumps to the time an animation waits for, up to 1.5 s into the frame. `GessoRuntime.wakeForNextAnimation(now)` says when that is and asks for the frame.
