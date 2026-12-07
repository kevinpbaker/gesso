---
'gesso-core': minor
'gesso-framework': minor
---

`tokens_view` gives the motion as well as the theme: each duration in milliseconds, each curve as CSS, and each spring with how long it takes to settle and its move as a CSS `linear()` curve. `find` takes a `duration` in milliseconds and names the nearest. A design editor gives the motion it designs in as `motion` beside its themes (`renderThemesWith`). `springCurve(spec)` in `gesso-core` gives a spring's settle time and curve for code that has no springs.
