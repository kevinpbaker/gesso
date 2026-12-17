---
'gesso-core': patch
'gesso-framework': patch
---

Panning a board of many `rasterize` subtrees no longer looks for the ones to draw ahead until the pan has stopped. They are drawn off screen only once no frame has been drawn for a quarter of a second, but after every frame of a pan the search worked out where each one without pixels was, and then found that it was too early: on a board of 1,500, 2 to 3 ms a frame in headless Chrome and 0.6 in Node. It now sees first that it is too early, and once it is quiet it goes through the elements above them once for all of them. The same subtrees are drawn ahead, in the same order.
