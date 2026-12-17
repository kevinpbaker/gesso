---
'gesso-core': patch
---

Resizing a large page takes about a tenth less time. A new window width asks nearly every node for its size again, and each question was a new object that was compared value by value with the answers the node remembers. A node is now asked with the constraints it already holds, or with those its sibling was asked, and its remembered answers are found without keeping a list in order. A step of a resize takes 24.3 ms instead of 27.3 for 24,600 nodes; at 2,500 nodes, where it takes under 3 ms, it is 4 to 7% less. The virtualization guide now says what a resize costs a long page, and to use `LazyList` for content that can grow long.
