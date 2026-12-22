---
'gesso-core': patch
'gesso-framework': patch
---

The page no longer draws a page-scrolled surface hidden with `visible: false` on it or above it, nor takes the wheel over it. The worker sends the hidden surfaces (`hidden`) when they change, and the page keeps their box, camera and tiles for when they show again. Before, a hidden surface stayed in the layout, so it was not gone, and the page drew its last tiles on: Mockz's side card hides the lists of the tabs not chosen, and each tab's list stayed drawn under the next.
