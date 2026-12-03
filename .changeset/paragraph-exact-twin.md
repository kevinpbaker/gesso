---
'gesso-core': patch
---

`ParagraphTextMeasurer.layout` hands out a paragraph laid out at the same width with `exactWidth` the other way, when no word is wider than that width. Layout asks for wrapped text at the width its box may take and paint at the width the box took, which is the same number, so every wrapped field was laid out twice: once in layout and again in the frame that first drew it. On a long Calcwright sheet that was 5 ms of paragraph layout over a scroll down, inside the frames that drew each field as it came into view.
