---
'gesso-components': patch
---

Radio groups, segmented controls, native inputs and pagination derive their properties with `mapped` and `combined` in place of RxJS's `map` and `combineLatest`, as buttons and text inputs already do. Held by each, measured on a page of two hundred: a `RadioGroup` of three goes from 108.5 to 79.4 KB, a `SegmentedControl` of three from 84.8 to 68.4, a `NativeInput` from 75.5 to 62.5, and a `Pagination` of nine pages from 477.8 to 335.4, which also mounts in 676 µs where it took 891.
