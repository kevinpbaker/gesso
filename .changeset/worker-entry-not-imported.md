---
'gesso-vite-plugin': patch
---

A worker's build puts the modules it loads at start and a lazy chunk also imports in a chunk of their own, `worker-shared`, so no lazy chunk imports the worker's entry chunk. WebKit runs a worker's entry again when a chunk imports it: in a render worker that was a second `renderRoot`, which took every message from the one drawing. Calcwright's desktop app on Linux drew its first frame and then answered no click, key or resize, and a resized window showed that frame stretched. A worker that loads nothing on demand is built as before, and an application that sets its workers' `codeSplitting`, `advancedChunks` or `manualChunks` keeps its own.
