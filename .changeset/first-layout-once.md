---
'gesso-core': patch
'gesso-framework': patch
---

Opening a page does less work. The first frame uses the layout made as the page was built instead of laying everything out a second time, unless something changed in between. A text is no longer measured twice to be given the height it already has. Inherited values such as the theme and the text style are worked out about once per element as a tree mounts, however deeply it is nested. A page of 3,000 nodes opens in about 111 ms instead of 123, and resizing a screen of 500 paragraphs takes 22 ms a step instead of 25.
