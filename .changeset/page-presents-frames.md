---
'gesso-framework': minor
---

The page shows the render worker's frames (`presentFrames`, on by default with Canvas2D). The worker draws into a canvas of its own and sends each frame, copied whole, with what it changed for the surfaces; the page applies both in one task, so a frame and the lifts it sent show on the same refresh. A canvas handed to the worker shows its frames when the browser takes them, which a busy worker can hold back: on CI's runner a frame came more than a second after its lifts, and the page played a node over the frame before, where an older copy of it still stood. One frame is with the page at a time; frames drawn meanwhile leave as the newest one with all their changes. WebGPU, or `presentFrames: false`, keeps the transferred canvas.
