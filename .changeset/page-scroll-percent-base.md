---
'gesso-core': patch
---

A `pageScroll` view's children resolve percentages against the view again, as the children of a view without `pageScroll` do. Since every scroll view became page scrolled, a child with `minHeight: percent(100)` (a page that centers its content in the view) was only as tall as its content, and a `height: percent(25)` child had no height. The sizes follow the view when it resizes too.
