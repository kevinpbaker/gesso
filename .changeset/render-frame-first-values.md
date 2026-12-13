---
'gesso-core': patch
'gesso-framework': patch
---

`renderFrame` can wait for data a tree is still waiting on. With `awaitFirstValues`, it settles only once every Observable child, and every component whose Observable has sent nothing yet, has sent its first view, up to `settleMs`: a card that fetches its brush SVG before it draws is drawn with it, where at the fast pace it was drawn empty. `GessoRuntime.childrenAwaitingFirstValue()` and `UiGraph.childrenAwaitingFirstValue()` count them, and `UiChildrenBinding.awaitingFirstValue` says it of one. Off by default.
