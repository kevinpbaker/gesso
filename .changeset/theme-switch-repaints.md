---
'gesso-core': patch
'gesso-framework': patch
---

Switching the theme repaints and no longer lays the page out again. On a page of 3,000 nodes a switch to dark took 20 ms of one frame, most of it laying out what had not moved, and now takes about 6. Text that names a type role is still laid out again when the new theme sets that role in a different size, weight or family.

A shadow that changes by itself, such as one that grows under the pointer, is now drawn and cleared as far as it reaches. Before, a frame that only repainted kept using the reach the old shadow had.
