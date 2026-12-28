---
description: A list of any length that mounts only the rows in view, what the estimate and the corrections do, and what the window costs per frame.
---

# Virtualization

A `<scrollview>` measures and places every child it has. That is the
right answer for a settings panel and the wrong one for a log: ten
thousand rows means ten thousand nodes, ten thousand measurements, and
a frame that costs whatever the data costs.

A lazy list inverts that. Only the rows in the viewport exist, and the
rest of the list is two spacer boxes.

The payments log below has fifty thousand rows. Scroll it, show the
newest first, and load ten thousand more: none of those changes how
many rows exist.

<LiveExample id="virtualization" height="380" />

<<< @/src/examples/VirtualizationExample.tsx#lazy

## What is actually there

`LazyColumn` is a `ScrollView` whose children come from a window. On
any frame the children are:

1. a lead spacer, as tall as the rows above the window,
2. one keyed wrapper per mounted row,
3. a trail spacer, as tall as the rows below it.

At the size this page embeds, that is eleven wrappers and two boxes,
for fifty thousand rows. The spec beside the example pins the exact
window: eight rows fit in the 212 pixels inside the list's padding, and
the overscan band adds three more past the bottom edge.

The wrappers are keyed, so a row that stays in view keeps its node and
its component across a scroll, and a row that leaves is disposed like
any removed child.

`LazyRow` is the same thing along the horizontal axis. `LazyGrid` is
the vertical one with shared column tracks: every mounted row is a
`Grid` with `subgrid: 'columns'`, so its cells line up with a header
that is rendered once and can be made `position: 'sticky'`. Rows and
header have to be items of a single grid, because tracks cannot be
sized across grids that cannot see one another.

## The estimate, and the corrections

Nothing knows how tall a row is until it has been mounted and measured,
so the window starts from `estimatedExtent` and corrects itself:

- Every measured row whose extent differs from the estimate contributes
  one correction entry, kept sorted by index.
- The offset of row _i_ is `i × estimate` plus the corrections before
  _i_, and the first visible row is a binary search over that.
- So a list costs memory and time in proportion to the rows someone
  has looked at, never to the count.

Two consequences follow, and both are the behaviour of every
estimate-based virtualizer.

**The scroll range is an estimate too, and it settles.** Before
anything is scrolled, the example's list is fifty thousand rows at the
estimate tall, which is what gives it a scrollbar. Give
`estimatedExtent` your rows' real height and there is little to settle.

**Dragging a scrollbar far into rows nobody has seen lands on
estimates**, which then correct as those rows are measured. When a
correction changes the size of the content _above_ the first mounted
row, the window reports the difference and the scroll offset is moved
by it, so the row under the reader's eye does not jump. In practice
that only happens scrolling upward into unmeasured territory.

## The count and the revision

Two values the window cannot work out for itself are bound rather than
fixed at construction, and both arrive through the same `lazySource`
modifier the list attaches to its own node.

`count` is how many rows there are. Hand it an Observable and the list
follows: measurements past the new end are dropped, because a shorter
list that kept corrections for rows it no longer has would claim scroll
range that is not there.

`revision` is any value that changes when what an index _means_
changes: a sort, a filter, a page of data arriving. The mounted rows
are rendered again and their measurements forgotten, but the indices
and the keys do not move, so the rows are reconciled in place rather
than rebuilt and the list stays exactly where it was. The example
passes the order cell that its row renderer reads, which is the usual
shape.

## What it costs per frame

The runtime runs a [`virtualize` phase](/tooling/frames-and-phases)
before it collects the frame's changes. For each scroll container with
a window, it reports the offset a wheel has just written, the viewport,
and the measured height of each mounted row. So **rows a scroll reveals
are mounted, laid out and painted on the frame of the scroll**, with the
estimate standing in for their height for that one frame. With no lazy
list the phase costs nothing, and the profiler shows zero. What is left
is one wrapper node per mounted row.

## What it spares a resize

A new window width asks every mounted node for its size again, because
any of them may wrap differently, in view or not. A `<scrollview>` pays
that for every row it holds, so a long one makes the window's edge lag
behind the pointer during a drag. A lazy list pays it only for the rows
in view, so a resize costs the same however long the list is. The same
goes for a row added at the top, which moves every mounted node below
it. Content that can grow long belongs in a `LazyList`, or in a
`LazyColumn` with your own chrome.

## What does not survive

**A row that scrolls out of view is gone.** Its nodes are disposed and
its component is unmounted. The row renderer runs again when that
index comes back, so anything a row must keep belongs in the app's
state, not in the row. A plain `<scrollview>` keeps its rows.

**Only the mounted rows are in the semantics tree.** The `LazyList`
component adds real `posInSet` and `setSize` values, so a screen reader
is told the list has fifty thousand rows, not eleven.

## Which one to use

| You have                            | Use                                                      |
| ----------------------------------- | -------------------------------------------------------- |
| A long sequence and your own chrome | `LazyColumn` or `LazyRow`                                |
| A long sequence, selectable, keyed  | [`LazyList`](/components/lazy-list)                      |
| Rows with fields that line up       | [`DataTable`](/components/data-table)                    |
| Rows that are not all in memory     | A [`source`](/recipes/server-rows) for either grid       |
| Rows under headings that open       | A `source` with a [`group`](/recipes/grouped-rows)       |
| Nested data                         | [`Tree`](/components/tree)                               |
| Fewer rows than fill two screens    | A plain [`<scrollview>`](/layout/overflow-and-scrolling) |

Use the engine primitive when the list is part of your own layout. Use
a component when the list is a control: it adds the roles, the keyboard
and the selection over the same window. A lazy list is still a scroll
container, so the wheel, the scrollbars and touch work as on
[overflow and scrolling](/layout/overflow-and-scrolling).

## What was checked

The engine's specs pin the window's arithmetic: the first window from
the estimate, moving with a scroll, stable keys, sparse corrections,
index lookup after corrections, anchoring, the empty and end cases, the
row axis and custom keys.

The spec beside the example checks what this page says of it: fifty
thousand rows mount exactly eleven wrappers, the scroll range spans
every row before any is measured, a wheel 20,000 px down mounts a new
window of the same size with none of the first rows in it, a larger
count is followed into the scroll range, and flipping the order redraws
the mounted rows without moving the list. Those figures use the test
text measurer, which makes them exact; the rows have explicit heights,
so the window is the same size in a browser.

## Next

[Asking the engine why](/layout/explain) is what to reach for when a
box, in a lazy list or anywhere else, comes out a size you did not
expect.
