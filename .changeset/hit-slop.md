---
'gesso-core': patch
---

New `hitSlop` prop: a pointer that lands this far outside a node's box still hits the node, so a small icon button can have a target the size of a finger without a larger box. It takes a number for every side or `{ top, right, bottom, left }`. It applies to pointer, wheel and selection input in both renderers and to devtools hit stacks. A clipping node takes hits in its slop itself, not its children.
