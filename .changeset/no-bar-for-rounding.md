---
'gesso-core': patch
---

A scroll container shows a scrollbar only when its content passes it by more than half a pixel, the limit the wheel already had. Before, a box placed at a fraction of a pixel, such as a centred dialog in a scaled interface, could measure its content a rounding error wider than itself and show a horizontal bar with nothing to scroll to.
