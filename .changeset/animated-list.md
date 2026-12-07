---
'gesso-framework': minor
---

`AnimatedList` is a list whose rows enter and leave in place.

- A row that stops appearing keeps its slot for as long as its `exit` runs, then goes, and the rows after it move up into the gap by `animateLayout`. A row that arrives pushes its neighbours aside the same way. Props: `children` (keyed), `enter`, `exit`, `timing`, `stagger` (`{ each, start?, limit? }`: the rows that arrive in one change enter one after another, in list order), `layout` (`AnimateLayoutOptions` or `false`), `direction`, `gap`, `width`, `height`, `exitTimeout`.
- It shares `Presence`'s keyed bookkeeping rather than copying it: a row that comes back mid-exit keeps its node, the exit's fallback runs on the clock, and on a holding clock a row scrubbed to the end of its exit is kept, so scrubbing back brings it back.
- The inspection report gives a row's motion the list's `exit`, as it does a layer `Presence` shows.
