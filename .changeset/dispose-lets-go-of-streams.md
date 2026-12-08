---
'gesso-core': patch
'gesso-framework': patch
---

A disposed runtime lets go of the streams its props were bound to. A prop bound to a stream that outlives the runtime, such as a theme or a clock shared by many frames, kept that stream subscribed after `dispose()`, and through it the whole tree. A worker that draws frame after frame with `renderFrame` and one shared stream grew by tens of megabytes a frame until it was stopped. `UiGraph.disconnectAll()` stops every binding of a graph, and `GessoRuntime.dispose()` calls it.
