---
'gesso-core': patch
'gesso-framework': patch
---

A `LazySheet` whose row count fell to 0 went on drawing its last rows. It now lets them go and keeps its header, so a `DataGrid` with no rows still shows its columns. One with fewer rows than it freezes drew nothing, and now draws the rows it has. An application with no `LazySheet` no longer loads its code, which takes 2.4 kB off the render worker.
