---
'gesso-framework': patch
---

A wheel the worker scrolls a page-scrolled list with now scrolls its whole delta. The page reports each camera the worker sets back to it a frame or more late, and the worker took a report of an older set as the page's own move: it pulled the list back, and the scroll in flight stopped there, 9 to 120 px into a 120 px notch over a form field. Each `set` now carries a `seq`, each `surfaceCamera` report the `seq` of the last set the page applied, and the worker drops a report from before its last set.
