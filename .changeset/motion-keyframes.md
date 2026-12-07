---
'gesso-core': minor
'gesso-framework': minor
---

`keyframes([...])` takes a motion through several stops over one duration: a press that overshoots and settles, a notice that nudges, a badge that pulses.

- `motion({ state: keyframes([{ at: 0, scale: 1 }, { at: 0.4, scale: 1.15 }, { at: 1, scale: 1 }]), duration: 'slow' })`. Each stop is a motion state at `at` (0 to 1); a stop's `easing` is the curve to the next. A channel with no stop at 0 starts where it is, one with no stop at 1 ends at rest. `{ repeat: true }` loops it while it is the state.
- Each channel runs as a `UiKeyframes` animation on the driver, on the clock where it is drawn, so slowed play, scrubbing (`holding` and `seek`), `endsOn` and a settled board work as they do for any tween. The modifier host has `keyframes(cell, stops, options)`.
- The inspection report gives a keyframed motion's stops as written, `keyframes: [{ at, ...channels, easing? }]` and `repeat`, for a handoff to write as `@keyframes`, both when the state is written as keyframes and when a bound state gives them (`motionKeyframesPlaying(args)` in `gesso-core` says which a modifier is playing).
