---
'gesso-core': patch
---

`reserveBorder` makes a border take room, as a CSS border does: the box's content is laid out `borderWidth` in from each side, on top of the padding, and a hugging box grows by the border on each side. Without it a border is paint alone, drawn inside the box and covered by any child that reaches the edge, which is why a card whose header or picture runs to its edge needed `padding={1}` to keep its outline showing. The default is unchanged, so no existing layout moves. `borderWidth` now marks layout dirty when it changes, for the boxes that reserve it.
