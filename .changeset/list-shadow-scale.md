---
'gesso-core': patch
---

A scaled box inside a surface's `surfaceLive` subtree casts its shadow under itself. The renderer throws a shadow by a distance in device pixels, which it works out from the context's transform. A display list has none to report, so the transforms between the subtree and the box were left out: a card drawn at 1.5 times had its shadow a third of the card's width to its right, cut off with a hard edge. A list now answers the transforms recorded in it (`shadowTransform`), for `boxShadows` and `textShadows` alike.
