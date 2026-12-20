---
'gesso-core': minor
'gesso-framework': minor
---

`pageMotion={false}` keeps the motion of a node, and of everything in it, on the render worker. Motion the page can play is played there by default; this is the way out for a subtree whose motion the worker has to draw each frame.
