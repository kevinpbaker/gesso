---
'gesso-core': patch
---

A laid-out node takes less memory. Margins, size limits, scroll state and what only a few nodes are placed or drawn by (insets, z-index, sticky shifts, shadows, subgrid tracks) were numbers on the layout record of every node. A record now gets them in an object of their own when it first has one. They are read and written under the same names. Together with the constraints that siblings now share, a page of plain rows keeps 3.3 KB a node instead of 4.0.
