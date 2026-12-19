---
description: Keep cells cheap when there are thousands of them, with batch for many writes and fanOut for many readers of one source.
---

# Cells at scale

A few dozen cells cost nothing you can measure. Two shapes stop being
free at thousands: many writes that one `computed` follows, and many
nodes that each read their own slice of one source. `batch` and `fanOut`
are the answers. Read [Cells and bindings](/guide/cells-and-bindings)
first.

## `batch`: many writes, one recompute

Each write to a cell works out every `computed` that follows it again,
and everything that follows those. A document that moves every block
down a page, one block at a time, works out its file, its history and
its pages once for each block. `batch` holds the computeds back until the
writes are done, then works each one out once:

```ts
import { batch } from 'gesso-framework';

batch(() => {
  for (const block of below) block.y.value += shift;
});
```

A cell written inside has its new value at once, and its own subscribers
hear it at once. A computed read inside works out what is waiting first,
so it is never stale.

## `fanOut`: one source, many readers

A grid, a timeline and a log viewer all have the same shape: one source,
and N things on screen that each read one part of it. The first spelling
that comes to mind is a pipe per part:

```ts
const cell = cells.pipe(
  map(all => all[key]),
  distinctUntilChanged()
);
```

It does not scale. Every emission runs N pipelines, whatever changed, and
each pipeline is one more observer on one Subject, which RxJS removes by
scanning the list: so unmounting a window of N costs N². At a few dozen
nodes, none of that is measurable. At ten thousand, it is the frame.

`fanOut` is the same idea with the costs the other way round:

```ts
const cells = fanOut(sheet.view.cells, (all, key) => all[key] ?? null, {
  initial: null,
  changed: (next, previous) => next.touched
});

const cell = cells.for(`${row}:${column}`); // a stable cell, made on demand
Text({ text: cell });
cells.release(`${row}:${column}`); // when it leaves the screen
```

It holds one subscription on the source for the whole registry, whatever
N is. Each cell has its own subject with one observer, so its teardown
costs the same at any size. `changed` is where the frame is won: a source
that knows which keys a patch touched reads only those, so a change to
one cell of ten thousand costs one read. Leave it out, and every live key
is read on every emission, which is what the pipe costs too.

Measured with ten thousand live keys, against a pipe per key:

|                         | mount   | one key changes | unmount |
| ----------------------- | ------- | --------------- | ------- |
| a pipe per key          | 29.8 ms | 2.2 ms          | 9.7 ms  |
| `fanOut`                | 10.7 ms | 2.2 ms          | 4.0 ms  |
| `fanOut` with `changed` | 10.8 ms | 0.1 ms          | 3.7 ms  |

### A registry holds what you give it

A registry holds a key until `release`, and the source until the last key
goes. The surfaces that need it mount and unmount on purpose, and a cell
that went with its last binding would be built again on every scroll
frame. It is the one thing here that can go wrong without a sign, so a
registry that grows past a couple of thousand keys and releases none of
them warns once.

### It compares by reference

`select` and `computed` with `equal: 'structural'` compare by content.
`fanOut` compares by reference, because it runs once per live key per
emission. With ten thousand keys and a source that sends all of them
again, which is what a scroll does, structural comparison costs 1.9 ms
against 0.8. Pass `equal: 'structural'` when the reader builds a value
rather than passing one through. Better still, give back the same object
for a key that did not change, and keep the cheap test.

### When to use it

Use it when N is large **and each emission touches few of them**. A
source that sends its whole window again on every scroll gets the
cheaper mount and teardown, and nothing from `changed`, because every
key did change. A log that appends, a presence list and a dashboard of
separate tiles are where the 0.1 ms comes from.

For a list of components, [`Each`](/guide/lists-and-conditionals) is
still the answer: a row that is a component already has its own identity
and its own inputs.

## Next

[State and services](/guide/state-and-services) is where a value goes
when it outlives a screen.
