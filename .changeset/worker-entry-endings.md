---
'gesso-vite-plugin': patch
---

The plugin finds a worker entry that ends in `.tsx`. It looked for `RenderWorker.tsx` and `AppWorker.tsx`, and for every other name only as `.ts`, so an application whose render worker was `worker.tsx`, which is what the README showed, failed to build with "found no render worker". Every name it looks for now works with either ending, `.ts` first.
