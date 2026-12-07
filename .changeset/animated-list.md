---
'gesso-framework': minor
---

`AnimatedList` is a list whose rows enter and leave in place.

- A row that stops appearing keeps its slot for as long as its `exit` runs; then its slot closes on the clock, timed by `layout`, and the rows after it follow it up, its gap included, before the row goes. Because the close is a tween on the clock, a held clock scrubbed past the exit shows the gap close, and scrubbed back shows it open. A row that arrives pushes its neighbours aside by `animateLayout`. Props: `children` (keyed), `enter`, `exit`, `timing`, `stagger` (`{ each, start?, limit? }`: the rows that arrive in one change enter one after another, in list order), `layout` (`AnimateLayoutOptions` or `false`), `direction`, `gap`, `width`, `height`, `exitTimeout`.
- It shares `Presence`'s keyed bookkeeping rather than copying it: a row that comes back mid-exit keeps its node, the exit's fallback runs on the clock, and on a holding clock a row scrubbed to the end of its exit is kept, so scrubbing back brings it back.
- The inspection report gives a row's motion the list's `exit`, as it does a layer `Presence` shows.
