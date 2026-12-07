---
'gesso-core': patch
'gesso-components': minor
---

Popover, Menu and Toast enter and leave with motion of their own, and a Dialog leaves the way it came, on the clock where they are drawn.

- `Popover` and `Menu` fade and grow a little out of their anchor's side, and leave the same way. `Toast` fades in rising 8 pixels, and leaves the same way. Each takes `enter` and `exit` (a motion state, or `null` for none), read when it opens and closes. A panel stays in the overlay layer until its exit has played; opened again on its way out, it turns round where it stands. A press on a menu's backdrop still closes it at once.
- `Dialog` fades and shrinks out after Escape, its close button or `open` going false, and reports `onClose` once it has gone. A press on the backdrop still closes it at once.
- On a settled clock (a design tool's board) every panel is drawn open at rest and goes at once; under reduced motion it comes and goes at once.
- The default fades start from an opacity of 0.001, not 0: the focus manager treats a node at opacity 0 as inert, and a panel has to take focus on the frame it opens.
- `motion()` set to a state and back before a frame had passed no longer ends at the first state: the way back cancels what was still driving a channel away.
