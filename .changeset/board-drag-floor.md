---
'gesso-core': patch
---

Dragging or resizing a frame on a surface no longer repaints the surface's floor on every step. The floor is the coarse copy of the whole content shown under tiles not yet painted. Each step of a drag changed the content under it, so on the next still frame every floor tile the change crossed was taken off the page and painted again, walking the content at the floor's level. A floor tile something changed on still leaves the page at once. It is now painted again once the content has rested for 300 ms; `nextRepaint` asks for that frame. Under the view's tiles the floor does not show. On a 47-screen Mockz board the render worker's time per drag step fell from 7.0 / 14.4 ms (p50 / p95) to 3.3–3.6 / 8.5–10.9 for a resize, and from 5.6 / 11.3 to 3.9–4.0 / 6.7–8.3 for moving a box.
