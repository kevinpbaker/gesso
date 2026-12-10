---
'gesso-core': patch
'gesso-framework': patch
---

`InspectionService.nodesAt` (and `UiHitTester.hitStack`) take `within`: only that node and what it holds are listed, and nothing else in the tree is looked at. The walk goes straight down to it through the clips, transforms and scrolls above it, as the whole walk would. A design tool that picks inside one frame of a board of hundreds no longer walks every frame on each pointer move only to throw them away.

The stack under a point also passes over every subtree the point is outside of, as `hitTest` has done since subtree bounds came in. It walked the whole tree before: on a board whose content does not clip, that was every frame's subtree on every pointer move. In isolation, a stack on a board of 3,000 frames went from 13.6 ms to 0.14 ms, and on 10,000 from 63 ms to 0.6 ms.
