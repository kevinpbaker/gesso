---
'gesso-components': patch
---

`Image`, `Video`, `Picture` and `VideoPlayer` take a theme radius name for `borderRadius`, and `Skeleton` for `radius`, as a box does: `<Image borderRadius="small" />` type-checks. They took only a number in their types, while what they draw always took the name.
