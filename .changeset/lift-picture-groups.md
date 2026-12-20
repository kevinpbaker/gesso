---
'gesso-core': patch
---

Keep every opacity group in a lifted node's picture. The picture was drawn with its bounds in layout pixels, so at more than one device pixel a layout pixel a faded child past them was dropped, as a disabled button at the right edge of a pushed screen in Mockz's Play.
