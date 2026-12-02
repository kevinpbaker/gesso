---
'gesso-framework': patch
---

A channel message of very many patches reaches the render thread. Queued for the next frame, its patches were spread into one `push`, and a message of more than a call takes arguments (a Calcwright worksheet of plots changing thousands of points at once) threw "Maximum call stack size exceeded" and was lost. They are queued one at a time now.
