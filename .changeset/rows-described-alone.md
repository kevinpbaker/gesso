---
'gesso-core': patch
'gesso-framework': patch
---

Adding, removing, hiding or showing something on a page whose outer columns have no `role` no longer describes the whole page again for accessibility. The walk started at the nearest node with an accessibility record above the change, and where there was none it took in every node. It now starts at the root there, and keeps what did not change. On a page of 24,600 nodes a row added at the top costs about 0.4 ms of accessibility work where it cost 13 to 18, and describing a whole page takes about a third of the time it did. A list turned round, and rows that move while one of them gets a name, now also end up in the right order in the accessibility tree, and a name that an element takes from its text is no longer missed at times.
