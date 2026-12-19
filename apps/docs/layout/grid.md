---
description: Tracks, spans and gaps, what each track size means, and the point at which nesting rows inside columns stops being the right answer.
---

# Grid

A `<grid>` lays its children into the cells of tracks you declare. One
container decides both axes, which is the whole difference from a
`<column>` of `<row>`s: the tracks belong to the grid, so every row of
cells is measured against the same widths instead of each arriving at
its own and hoping they agree.

## One shared track

The product details below are two tracks wide. The first is `auto`, so
it is as wide as the widest label in the whole grid, not in its own row.
Turn on **Full labels**: the price label gets longer, and every value
moves, including the two rows whose labels did not change.

<LiveExample id="grid" height="320" />

<<< @/src/examples/GridExample.tsx#table

Three `<row>`s could not do that. Each would size its own label, and
lining them up would mean choosing a width by hand and changing it
whenever the copy changed.

## Tracks

`columns` and `rows` take arrays of track sizes. Five things are legal
in one, and each answers a different question:

| Track size           | What the track gets                                                   |
| -------------------- | --------------------------------------------------------------------- |
| `120`                | Exactly 120 px                                                        |
| `percent(25)`        | A quarter of the grid's content box on that axis, when it is definite |
| `auto`               | As much as the largest item in it needs                               |
| `fr(1)`              | A share of what is left once the other tracks have taken theirs       |
| `minmax(100, fr(1))` | A share, but never less than 100 px                                   |

```tsx
import { auto, fr, minmax, percent, repeat } from 'gesso-core';

<grid columns={[auto, fr(1), fr(2)]} rows={[40, auto]} gap={12}>
```

`repeat(count, ...sizes)` builds an array rather than being a value of
its own: `repeat(3, fr(1))` is three equal tracks, and
`repeat(2, 120, fr(1))` repeats the pair, giving four tracks. The count
is an integer you supply.

`repeat('auto-fit', ...sizes)` and `repeat('auto-fill', ...sizes)` let
the grid count, as CSS's `repeat(auto-fit, ...)` does: as many
repetitions as fit the grid's width, each track counted at its largest
size that is a length, else its smallest, with the gaps, and at least
one. `auto-fit` then drops the repeated columns no item is in, so the
items share the width; `auto-fill` keeps them empty.

```tsx
// Cards at least 200 wide, as many to a row as fit.
<grid columns={repeat('auto-fit', minmax(200, fr(1)))} gap={16}>
```

As in CSS, every track of a list with an automatic repeat needs a length
to count by: `fr(1)` or `auto` alone throws, `minmax(200, fr(1))` does
not. A list holds one automatic repeat.

Two behaviours are worth knowing before you reach for `fr`:

- **`fr` has a floor.** A flexible track is treated as
  `minmax(auto, fr)`, so an item that spans it alone still raises the
  track to its min-content size. An `fr(1)` column never gets narrower
  than the longest word in it, which is usually what you wanted and
  occasionally a surprise. Use `minmax(0, fr(1))` when you genuinely
  want the track to be allowed to go below its content.
- **`fr` needs a definite size to divide.** Given no definite width, the
  grid sizes flexible tracks from the largest share any item demands
  rather than from free space, because there is no free space to share.

## Implicit tracks

Items that run past the tracks you declared get new ones. `autoRows` and
`autoColumns` size them, defaulting to `auto`:

```tsx
<grid columns={[fr(1), fr(1), fr(1)]} autoRows={80} gap={8}>
```

`autoFlow` decides which axis fills first: `'row'` (the default) fills
each row left to right and adds rows at the bottom, `'column'` fills
each column top to bottom and adds columns at the end.

## Placing an item

Auto-placement walks a cursor forward through the cells, so children
land in the order they are written. Any item can opt out and say where
it goes:

| Prop         | On the item                           |
| ------------ | ------------------------------------- |
| `column`     | The 1-based column line it starts at  |
| `row`        | The 1-based row line it starts at     |
| `columnSpan` | How many columns it covers, default 1 |
| `rowSpan`    | How many rows it covers, default 1    |

```tsx
<box column={1} row={2} columnSpan={2} />
```

Lines are 1-based and positive: `column={1}` is the first column, and a
value that is not a positive integer throws and names the property.
Items with both lines given are placed first, then items pinned to one
line, then everything else, so an explicitly placed item claims its
cells before auto-placement starts filling around it.

The cursor only ever moves forward. An item too wide for what is left of
a row starts the next one and leaves the cells it skipped empty, which
is what makes a span shift its neighbours down without either of them
saying anything. The note under the product details is a plain
`columnSpan={2}` and needs no container of its own.

## Gaps, alignment and distribution

`gap` sets both axes; `columnGap` and `rowGap` set one each, in pixels.

Two pairs of props do the aligning, and the split is the one that trips
people up:

- **`x` and `y` align an item inside its cell.** Both default to
  `'stretch'`, so an item with no size of its own fills its cell.
  `selfX` and `selfY` override the grid for one item.
- **`justifyContent` and `alignContent` distribute the tracks
  themselves**, in the space left when the grid is larger than its
  tracks: `justifyContent` moves the columns, `alignContent` the rows.
  Both take `'stretch'` (the default), `'start'`, `'center'`, `'end'`,
  `'space-between'`, `'space-around'` and `'space-evenly'`. Stretch
  grows the `auto` tracks into the leftover; the other values leave the
  tracks alone and move them.

```tsx
<grid columns={[120, 120]} justifyContent="center" x="start" y="center">
```

Note that `justifyContent` is a grid property. A `<row>` distributes its
children with `x`, not with `justifyContent`; see
[Flex in full](/layout/flex).

## Nesting one grid in another's tracks

A grid inside a grid normally declares tracks of its own, which puts it
back in the position of guessing. `subgrid="columns"` takes them from
the span it occupies in its parent instead:

```tsx
<grid columns={[auto, fr(1), fr(1)]} gap={8}>
  <grid subgrid="columns" columnSpan={3}>
    <text text="Ada" />
    <text text="Lovelace" />
    <text text="1815" />
  </grid>
</grid>
```

The inner grid's cells contribute to the outer grid's track sizes and
are then laid out in the tracks that result, so a row component can line
up with a header it never sees. Only the column axis is available, and
the reason is in the error you get for anything else: a virtualized
table's parent cannot see the rows that are not mounted, so its row
tracks are not something a row could share. A subgrid that finds itself
somewhere other than inside a grid falls back to its own `columns` and
behaves as an ordinary grid.

One difference from CSS here: a subgrid's own horizontal padding and
margins are not distributed into the parent's tracks.

## When to reach for grid

Use a grid when something has to line up across a boundary that one
container does not own:

- **Cells aligned down a column across several rows**, as in the
  example. Nested rows cannot do this without widths chosen by hand.
- **An item that covers more than one cell**: a header across the full
  width, a tile two columns wide. Nested rows and columns need a
  container invented for each.
- **A fixed shape**, such as a dashboard of tiles, a form of label and
  field pairs, or a calendar. The tracks state the shape once.

A `<row>` or a `<column>` is still right for one axis with nothing to
align across it: a toolbar, a pair of buttons, a stack of cards. Items
that should flow onto as many lines as they need want
[`flexWrap`](/layout/flex), because a grid's tracks are the ones you
declare.

## What is not here

The grid is a subset of CSS Grid. Each missing part has an answer:

| Not supported         | What to do instead                                                          |
| --------------------- | --------------------------------------------------------------------------- |
| Dense packing         | Place the items that would have backfilled, with `column` and `row`         |
| Negative line numbers | Count from the start: the track list is yours, so its length is known       |
| Named lines and areas | Use line numbers, or name them yourself as constants beside the track array |
| `subgrid` on rows     | Give the inner grid explicit `rows`                                         |

## What the numbers were checked against

The grid cases in the layout conformance suite are compared box for box
with headless Chrome: every kind of track, automatic repeats,
implicit tracks in both directions, explicit placement, spans that wrap,
alignment, track distribution, and margins and padding. Boxes are
computed once by the layout engine, so a track is the same width in
Canvas2D and WebGPU.

## Next

[Custom layouts](/layout/custom-layouts) is for the shapes neither flex
nor grid can make, such as a masonry wall: a short function over the
children's sizes.
