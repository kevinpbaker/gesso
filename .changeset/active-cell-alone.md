---
'gesso-core': patch
'gesso-framework': patch
---

Moving the active cell of a data grid no longer describes every cell again for accessibility. A node whose own record changes, such as its active descendant, its value or its label, leaves the records under it as they were, unless its role changed, or whether it is disabled. An arrow key in a `DataGrid` of 10,000 rows and 14 columns takes about as long as with accessibility off, where it took more than twice that.
