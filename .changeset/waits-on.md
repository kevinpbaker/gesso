---
'gesso-core': minor
'gesso-framework': minor
'gesso-components': patch
---

`AnimationService.waitsOn(clock)` says when the last wait on a clock (`after`) is due, as `endsOn` says when its last animation ends. A design tool's filmstrip reaches a toast's exit with it. A wait asked for with `after(ms, fire, { clock, fallback: true })`, an exit's safety net, is left out; Presence's and the overlays' own exit fallbacks are asked for that way.
