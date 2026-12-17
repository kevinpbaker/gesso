---
'gesso-core': minor
'gesso-framework': minor
---

A picture drawn smaller than its file is smooth in `renderFrame` from its first frame, as a browser draws it. A still draws each size once, and the smooth copy came only after a size held for two frames, so a shrunk picture had stepped edges. New options: `GessoRuntimeOptions.stillFrames`, `Canvas2DRendererOptions.stillFrames`, and `ScaledImageCache`'s `framesBeforeCopy`.
