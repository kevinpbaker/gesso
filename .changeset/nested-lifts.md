---
'gesso-core': minor
'gesso-framework': minor
---

Play motion inside motion on the page. A node that moves inside another moving node was left to the worker with it, so a card fading in on a screen being pushed froze whenever the worker was busy. Now MotionLifts lifts both when the outer node only moves and scales (no turn, no fade). The outer node's picture leaves the inner one out, and the inner one is sent from that picture's walk with `within`, its place and the clips between them as they are with the outer node at rest. The page moves it with the outer node's motion, then plays its own, on the page and in a page-scrolled surface. `setMotionLift` takes the outer node as a third argument; `motionLiftWithin` and `holdsNestedLifts` read it back. Where the page cannot move it with the outer node, both are drawn by the worker and counted as the `nested` refusal.
