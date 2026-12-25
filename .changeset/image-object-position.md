---
'gesso-core': minor
'gesso-components': minor
---

`Image`, `Video` and `Picture` take `objectPosition`, as CSS's `object-position`: where the picture sits when `objectFit` leaves room or cuts some off. Each of `x` and `y` is a share of that room, 0 at the start, 0.5 in the middle and 1 at the end, so CSS's `right` is `{ x: 1, y: 0.5 }` and `center bottom` is `{ x: 0.5, y: 1 }`. Any box with a picture takes it as a property, and an SVG picture is placed by it too. Unset, a picture is placed as before: centered for `contain` and `cover`, at the top left for `none`.
