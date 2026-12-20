---
description: Keep cells cheap when there are thousands of them, with fanOut for many readers of one source and batch for many writes.
---

# Cells at scale

A few dozen cells cost nothing you can measure. Two shapes stop being
free at thousands: many nodes that each read their own slice of one
source, and many writes that one `computed` follows. `fanOut` answers
the first and `batch` the second. Read [Cells and bindings](/guide/cells-and-bindings)
first.

Below, 1,440 squares show each minute of the day for a payments API.
Every square reads its own minute of one board, through one `fanOut`
registry. A new reading arrives every 0.6 seconds and changes two
squares, the minute that ended and the one that began, and the registry
reads only those two:

<LiveExample id="uptimegrid" height="290" />

<<< @/src/examples/UptimeGridExample.tsx#registry

<<< @/src/examples/UptimeGridExample.tsx#square

## Many readers of one source: `fanOut`

A grid, a timeline and a log viewer have the same shape: one source,
and N things on screen that each read one part of it. The first spelling
that comes to mind is a pipe per part:

```ts
const square = board.pipe(
  map(snapshot => colourOf(snapshot, minute)),
  distinctUntilChanged()
);
```

It does not scale. Every emission runs N pipelines, whatever changed.
Each pipeline is one more observer on one subject, and RxJS removes an
observer by scanning the list, so unmounting a window of N costs N². At
a few dozen nodes, none of that is measurable. At ten thousand, it is
the frame.

`fanOut(source, read, options)` turns the costs round:

- **One subscription** on the source for the whole registry, whatever N
  is.
- **One subject per key**, with its own observer, so a key's teardown
  costs the same at any size.
- **`for(key)`** makes a key's cell on first ask and returns the same
  cell after. Bind it as you bind any cell.
- **`release(key)`** drops a key when its node leaves the screen.
  `releaseAll()` drops every key, and `close()` drops them and the
  source for good, as the example does on unmount.

`read(snapshot, key)` works out one key's value from the source.
`initial` is what a key holds before the source has said anything.

### `changed` is where the frame is won

Without `changed`, every emission reads every live key and pushes the
ones that differ, which is what the pipe costs too. A source that knows
which keys a patch touched returns them from `changed(next, previous)`,
and the registry reads only those. The example's board carries the
minutes it changed in `touched`, so an update reads two squares, not
1,440. Return `undefined` when the source does not know, and every live
key is read.

With ten thousand live keys, `fanOut.budget.spec.ts` asserts these
counts against a pipe per key:

|                                        | a pipe per key | `fanOut` |
| -------------------------------------- | -------------- | -------- |
| Subscriptions on the source            | 10,000         | 1        |
| Reads when one key changes (`changed`) | 10,000         | 1        |

It also asserts that each key's subject has one observer when one node
binds it, which is why teardown stays linear.

### When to use it

Use it when N is large **and each emission touches few of them**: a log
that appends, a presence list, a board of separate tiles. A source that
sends its whole window again on every scroll gets the cheaper mount and
teardown, and nothing from `changed`, because every key did change.

For a list of components, [`Each`](/guide/lists-and-conditionals) is
still the answer: a row that is a component already has its own
identity and its own inputs.

### A registry holds what you give it

A registry holds a key until `release`, and the source until the last
key goes. The surfaces that need it mount and unmount on purpose, and a
cell that went with its last binding would be built again on every
scroll frame. A forgotten `release` is the one mistake here that shows
no sign, so a registry that reaches 2,048 keys without releasing one warns
once in the console.

### It compares by reference

`select` compares by content by default. `fanOut` compares by
reference, because it runs the test once per live key per emission, and
a structural test costs more on every one.
Pass `equal: 'structural'` when `read` builds a new value rather than
passing one through. Better, return the same object for a key that did
not change, and keep the cheap test. The example's `read` returns a
colour name, a string, so the reference test is the right one.

## Many writes, one recompute: `batch`

Each write to a cell works out every `computed` that follows it again,
and everything that follows those. A document editor that moves every
block down a page, one block at a time, works out its outline, its
history and its pages once for each block. `batch` holds the computeds
back until the writes are done, then works each one out once:

```ts
import { batch } from 'gesso-framework';

batch(() => {
  for (const block of below) block.y.value += shift;
});
```

A cell written inside has its new value at once, and its own subscribers
hear it at once. A computed read inside works out what is waiting first,
so it is never stale.

## Next

[Virtualization](/layout/virtualization) mounts only the rows on
screen, which is where `release` comes from in a long list.
