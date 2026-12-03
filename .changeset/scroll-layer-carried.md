---
'gesso-core': patch
---

A frame drawn in part no longer drops a scroll layer it did not reach because something inside the container changed off screen. It keeps the layer and carries the changes to the next frame that uses it, which paints them as damage. Before, a Calcwright edit whose results lay off screen dropped the sheet's layer, so its bands were lost and the layer had to be built again. A layer is still dropped when the container's own look changes while unreached (most likely it was hidden), when it carries more than 512 changed nodes, and on a whole frame that does not use it. A layer whose container is drawn inside another layer's walk is now dropped at once, since it could never be copied.
