---
'gesso-core': patch
---

A scroll view inside one that stops being scrolled by the page is placed where it stands on the screen. In that frame it was also painted into the outer view's last tiles, and the page drew it at its place in a tile, over whatever was at the window's left, until something painted it again.
