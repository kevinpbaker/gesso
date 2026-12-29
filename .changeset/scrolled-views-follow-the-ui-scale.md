---
'gesso-framework': patch
---

What is in a scroll view that the page scrolls (`pageScroll`, `surface`) is drawn at the new size when `ShellService.setUiScale` changes it. Its box and all around it were, and its rows stayed at the size before until the page was loaded again.
