---
'gesso-core': patch
---

The renderer's work ahead keeps to its deadline on large scenes. The search for pictures about to scroll into view continues where it stopped on the next turn, instead of walking every paint node at once. A kept subtree drawn ahead is drawn in bands of rows, a band a turn, each band culled to its rows, and the cache puts it in use once the last band is drawn; a change to the subtree starts it again from the top, and a frame that draws it first lets the bands go.
