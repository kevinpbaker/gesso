---
'gesso-components': patch
---

A Select, a DatePicker or a ColorPalette opened and closed in a dialog gives the keyboard back to the dialog. Its focus trap ended as the list left the tree, and the release that came after ended the dialog's trap under it, so Escape then closed nothing.
