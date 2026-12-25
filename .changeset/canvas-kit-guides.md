---
'gesso-components': minor
---

The canvas editing kit snaps a move to equal spacing as well as to edges and centres, draws its guides from end to end of what lines up with the size of each equal gap, and shows the distances to another shape while Alt is held. A shape can be turned (`CanvasShape.rotation`): its outline and handles turn with it, and a resize keeps the far side still. `CanvasSnapOptions.whole` moves, resizes and draws in whole steps. A box under 28 pixels across shows its corner handles only.
