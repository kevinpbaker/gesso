---
'gesso-core': patch
'gesso-framework': patch
---

A dialog that opens inside an `OverlayScope` no longer takes the focus from what is outside it. Its trap is taken from a `ref`, before its node is in the tree, and until then it counted as a trap of the whole application: a field outside lost the focus to the dialog, or to nothing where the scope was in an `inert` subtree. The trap now waits until its node is in the tree, in the same frame, so a field outside hears no blur. A dialog outside any scope takes the focus as it did.
