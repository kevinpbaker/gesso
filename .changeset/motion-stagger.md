---
'gesso-core': minor
'gesso-framework': minor
---

`stagger(index, { each })` gives a list that enters one row after another, in the design's own names.

- `motion({ delay: stagger(i, { each: 'fast' }) })` waits `i` times the vocabulary's `fast` where the row is drawn, so a design that changes `fast` changes its lists with it. `start` is how long the first row waits; `limit` is the last index that waits its turn.
- A motion's `delay` also takes a duration name, `delay: 'fast'`. `delayIn(motion, delay)` resolves either to milliseconds.
- The inspection report says a staggered row's turn as written, `stagger: { index, each, start?, limit? }`, and a named delay as its name, for a handoff to write as `transition-delay`.
