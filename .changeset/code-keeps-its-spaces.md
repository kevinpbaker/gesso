---
'gesso-components': patch
---

`RichTextEditor`: inline code made plain and then code again is what it was, also with a space at its edge. The space was left outside the marks, and code of only spaces became an empty pair after them. Code made from a selection now holds the spaces selected with it; bold, italic and strikethrough still leave them out, since they don't read as marked with a space at their edge.
