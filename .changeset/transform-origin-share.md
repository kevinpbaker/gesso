---
'gesso-core': minor
---

A `transform` takes `originX` and `originY`, the point it turns and scales about as a share of the node's own size, as CSS's `transform-origin` does: 0.5 and 0.5 is the middle at any size. A pivot in pixels is right only at the size it was written for, so a node turned about its middle at one width swung off it at another.
