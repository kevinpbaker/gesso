---
'gesso-components': minor
---

A `Tour`'s card glides with the hole from one step to the next, instead of jumping to the next target ahead of it. `arrow` points it at the target from the edge that faces it, on whichever side the card ended up. `card` draws the inside of the card for a design whose card is not Gesso's, from a `TourCard` (the step's words, the count, and `next`, `back` and `end`); `counter` words the count, such as "2 / 6"; and `cardWidth` sizes it. HighGuide's walkthrough card is 320 wide, with text buttons and chevrons, a "2 / 6" count and a 12 px arrow, and glides with its cutout.
