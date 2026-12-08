---
'gesso-core': patch
---

A loop keeps going after its page has been hidden. A hidden page lands its animations on their targets, so that an entrance is not frozen at its first value, and it landed a loop (`repeat: true`) too. A landed loop is finished, and nothing started it again when the page was shown: a `Skeleton` shimmer, or any loop a screen made with the default `snap` policy, stood still for good after one tab switch or hidden window. `AnimationDriver` now keeps a loop while the page is hidden, held where it is (a hidden page runs no ticks), and carries it on when the page is shown. A loop started while the page is hidden is kept and begins then. Reduced motion still lands a loop. Found in Mockz, where a loading shimmer in Play stopped after the window was hidden.
