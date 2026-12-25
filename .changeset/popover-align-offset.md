---
'gesso-core': minor
'gesso-framework': minor
'gesso-components': minor
---

An anchored node can move along its anchor's edge from where its placement lines it up: `anchorAlignOffset` on a node, `alignOffset` on an overlay entry and on `Popover`. A positive value moves it in from a `-start` or `-end` edge, toward the anchor's middle; a negative one moves it out past that edge. A menu that opens from a button inside a bar can now line up with the bar's edge rather than the button's, as Mockz's menu does from the mark inside its Find pill. It has no effect when centred, and the node is still kept inside its containing block. In right-to-left text it moves the same way from the edge it lines up with.
