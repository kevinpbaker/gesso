---
'gesso-core': minor
'gesso-framework': minor
---

A `staged` node builds a large subtree over several tasks. A component that mounts in it after the task has built for 8 ms (`STAGED_BUILD_MS`) waits for a later task, and the node is not drawn, hit, focused or read out until all of it is built. Once shown whole, later updates in it are built at once. Every lazy list item and every `EmbeddedScreen` is staged. `renderFrame` waits for staged builds (`stagedBuildsPending`).
