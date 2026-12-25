---
'gesso-core': minor
---

A child or binding that fails to build is now reported through `onBuildFailure`, with the id of the node it failed under, as well as to the console. A tool can show the failure where it happened instead of leaving a blank space.
