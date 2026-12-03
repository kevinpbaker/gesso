---
'gesso-core': patch
---

The text cache compares what a piece of text was drawn with field by field, rather than building a font string, a style string and a colour string for every piece of text on every frame, and it checks that once a draw rather than twice. That was half of what a scroll allocated: 103 MB to 55 MB over one pass down a long Calcwright worksheet.
