---
'gesso-framework': patch
---

Scrolling a lazy list or a data grid sends the accessibility mirror fewer positions. Each frame that mounted or dropped a row used to send the position of everything on screen: 1,135 of them a frame in one data grid, and now 347. While such frames follow one another, only the elements that changed and the focused one are placed on each frame. The rest are placed 120 ms after the last one, and once a second in between, as already happened for a scroll that mounted nothing.
