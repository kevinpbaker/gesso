---
'gesso-framework': minor
---

A node's inspection report says how its motion modifiers move it. `UiNodeReport.motion` lists each `motion`, `animateLayout` and `sharedElement` modifier with what it was given: the channels `initial` starts from (`{ opacity: 0, y: 12 }`), a `state` that is not rest (or `'bound'` when it follows a stream), the duration and easing as written (a token name, milliseconds, or a CSS curve), a spring, a delay, the shared name. A design tool's handoff writes keyframes from it, and its checker finds timings written in milliseconds. `motionReports(modifiers)` builds it. On what `Presence` shows, the motion's `exit` is Presence's exit, which the motion is given only once the layer is leaving.
