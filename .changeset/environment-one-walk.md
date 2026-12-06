---
'gesso-core': patch
---

A frame rebuilds the environments of nested dirty providers in one walk. A node whose environment changed and that lies under another such node is rebuilt by that node's walk, as every node beneath it is, down to a held one. A mock mounting on a board marked each of its nested providers, and each one walked the whole mock again: five walks of four thousand nodes in one frame, where one does.
