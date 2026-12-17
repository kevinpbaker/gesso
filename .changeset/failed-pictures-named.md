---
'gesso-framework': minor
'gesso-core': patch
---

`renderFrame` names each picture that failed in `failed`, with why, as `srcFailed` says it: every source it was given and why each did not load. A failed picture is drawn as its placeholder, which looks like one still on its way, and before, nothing said so; a compare against such a frame reported the hole as a change. A `borderRadius` that names no step of the theme's shape scale still draws square, and now warns once a name, as an unknown colour name does.
