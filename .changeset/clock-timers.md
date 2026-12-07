---
'gesso-core': minor
'gesso-framework': minor
'gesso-components': minor
---

Waits that change something on their own run on the clock where they are drawn, so a design tool playing a screen slowed, paused or scrubbed sees a toast leave, a tooltip open and an exit's fallback end when its motion says they would.

- `AnimationService.after(ms, fire, { clock })` and the modifier host's `after(ms, fire)` call `fire` once `ms` have passed on the clock, and return the way to call it off. On a slowed clock the wait is slowed; while it is paused it holds and asks for no frames; a seek past it fires it; on a settled clock it never fires, so a board's picture of an open toast stays open. Without a clock it is a plain timer, as before.
- `AnimationDriver.after(ms, fire, clock)` is the wait itself, measured from the first frame after the call.
- `Toast`'s `duration`, `Tooltip`'s `delay` (the component and the `tooltip()` modifier) and `Presence`'s `exitTimeout` use it. They used to count real time whatever the clock: at a quarter of the speed a toast left before its entrance had finished.
