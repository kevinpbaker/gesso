---
'gesso-framework': minor
'gesso-core': minor
---

`InspectionService.capture(node, scale)` gives a node as the window last drew it, as a PNG, at its box as drawn. A design tool's agent takes pictures of a live frame with it at moments it chose, such as a prototype's motion seeked along a held clock. Only a Canvas2D window is read back; otherwise it says why, as text. `LayoutEngine.drawnBox(node)` is the box it cuts: through the node's own transform as well as those above it, so a frame scaled to fit is taken at the size it is drawn.
