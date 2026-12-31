---
'gesso-core': patch
---

A node made `surfaceLive` where it stands is drawn. The live subtrees of a surface's content were looked for among the nodes a frame put in or took out; one whose `surfaceLive` was turned on later, such as the paragraph that takes the keyboard in a long scrolled document, was never found. The content's tiles leave a live node out, and no display list or live tile held it, so it was drawn nowhere: a blank where the paragraph was, in every browser. Turned off again, it stayed in the list as it last was.

A frame now finds the nodes marked and unmarked on it as well: one made live leaves the tiles and joins the list, in tree order, taking over the live subtrees inside it; one live no longer goes back onto the tiles, and what is live inside it stays live. `surfaceHover` subtrees are found the same way.
