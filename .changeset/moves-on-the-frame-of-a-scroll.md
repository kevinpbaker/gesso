---
'gesso-core': patch
---

What moves inside a view the page scrolls, on the frame that also scrolls it, is painted again. The layout leaves the moves inside a scroll container out of its list on a frame that scrolls it, because a renderer that draws the container on the canvas draws its whole viewport again. A view the page scrolls is kept as tiles, which a scroll moves and paints none of: a paragraph that took a line as the view followed its caret moved every paragraph under it, and the tiles kept them where they had been, the paragraph itself as it was. The moves in a subtree a renderer keeps apart (`trackMoves`, a surface's content) are now listed when the container that scrolled is outside it. A container that scrolls inside such a subtree holds its moves as before.
