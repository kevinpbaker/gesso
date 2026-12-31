---
'gesso-core': patch
'gesso-framework': patch
---

A caret that blinks in a view the page scrolls costs its own box, not its paragraph. The view's content is kept as tiles, and a blink marks the focused field for painting: every line of the field was painted again on each tile it lies across, a floor tile was painted whole 300 ms later, and the whole canvas was copied to the page on the frame after. Twice a second, for a caret one pixel wide.

- The field's caret alone is painted again when its blink is all that marked it. The runtime's blink now goes through `UiEditingController.blinkCaret`, which counts the mark as the caret's (`EditableTextModel.caretMarks`); `UiNode.dirtyMarks` counts every mark, and the renderer compares the two. Anything else that marks the field paints its whole box, as before.
- The floor under a scrolled view is painted again in parts, as its tiles are: the part a change reaches, or the whole tile once the changes are most of it.
- A tile, or the part of one painted again, draws only the lines of a short paragraph that reach it. A paragraph of sixteen lines or fewer was drawn whole on each.
- A caret in content the page shows no longer has the canvas drawn again on the next frame. That frame changed nothing, and was copied whole to the page: after every blink and every key typed.

In a document of forty paragraphs, an idle caret went from 1,149 runs of text and 78 bitmaps in 3.7 seconds to 131 and 15, and from 4.9 million pixels sent to 1,600. Typing at 24 keys a second took half the worker's time it did in WebKitGTK (1,409 ms to 711 ms over 110 keys) and four fifths in Chrome (385 ms to 313 ms). Nothing is drawn differently.
