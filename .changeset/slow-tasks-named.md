---
'gesso-core': minor
'gesso-framework': minor
'gesso-devtools': patch
---

In development, a render-worker task that takes longer than 50 ms is now reported, with what took the time: each component that built or reconciled in it (and the line that used it), each frame phase, each font face parsed and each picture drawn, the most first, with the time spent in each alone. The render worker's console says it at most once in two seconds, the devtools panel shows it in its console, and `InspectionService.slowTasks` emits each one. Gesso watches tasks once the JSX development runtime is used, which a production build never does: a production build does not carry the code that times tasks, and each frame and component reads one empty field. `watchSlowTasks(true)` or `watchSlowTasks({ thresholdMs })` turns the reports on in any build, and `globalThis.__GESSO_SLOW_TASKS__ = false`, set before the first element is made, keeps them off in development.
