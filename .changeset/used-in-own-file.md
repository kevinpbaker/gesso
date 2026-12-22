---
'gesso-vite-plugin': patch
---

A component's uses include the file it is declared in, where that file draws it (a part drawn by the page beside it). The catalog left that file out of `usedIn` always, as it did when a use was found by name and the declaring file named every component it declared. Uses are found by the tags a file writes now, so a part drawn only in its own file was said to be used nowhere: in budsense-mockz, 114 of 550 components are drawn in their own file, and all 86 that the catalog said were used nowhere are among them.
