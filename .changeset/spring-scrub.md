---
'gesso-core': minor
'gesso-framework': minor
---

A design tool's scrubber runs springs back, and knows how far to reach.

- On a holding `UiClock`, a spring moved back is worked out again from its start, so it runs back the way it came and forward again to the same values; moved ahead, it follows all the way there rather than 64 ms a frame. It used to hold at its end.
- Moved back into an animation's delay on a holding clock, a tween or spring shows where it starts, not where it had got to.
- `AnimationDriver.endsOn(clock)` and `AnimationService.endsOn(clock)` say when the last animation running on a clock ends, in its time: delays and springs included (a spring's time to rest is worked through once), repeating ones left out. Every animation gains `totalMs` and `endsAt(now)`.
