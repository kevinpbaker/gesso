---
description: Take a box out of flow and place it against its containing block, align the children of a stack, and decide what paints on top.
---

# Positioning a box

Rows, columns and grids place their children one after another.
`position="absolute"` takes a child out of that flow and places it by
its edges against a containing block, which is how a badge sits on a
card's corner. A `<box>` stacks its children at one origin, and `zIndex`
decides which of them is on top.

Two of the mugs below are running out. Their "left" badges are absolute,
pinned 14 px inside the corner of each card, and the cards with badges
are the same height as the one without.

<LiveExample id="positioning" height="240" />

<<< @/src/examples/PositioningExample.tsx#badge

## Four positions

`position` takes the same four values CSS does:

| Value      | What it does                                                                               |
| ---------- | ------------------------------------------------------------------------------------------ |
| `static`   | The default. The node is laid out in flow and the edge props are ignored                   |
| `relative` | In flow, then moved by its edge offsets. Its siblings do not move                          |
| `absolute` | Out of flow. It adds nothing to its parent's size and is placed against a containing block |
| `sticky`   | In flow until scrolling would carry it past an edge it named. See [sticky](/layout/sticky) |

`top`, `right`, `bottom` and `left` are the offsets, and `inset` sets
all four at once. Each takes a number or a percentage, such as
`percent(50)`.

## The containing block

An absolute node is placed against its **containing block: the nearest
ancestor whose `position` is `relative`, `absolute` or `sticky`**, or
the layout root when there is none. In the example the card is
`relative`, so the badge is placed against the card and not the page.

Three rules then decide its box, and they are CSS's:

- **Both edges on an axis and no size stretches it.** `left={0}
right={0}` makes the node as wide as the block.
- **Otherwise the node keeps its own size and one edge places it.** With
  both edges and a size, `left` wins over `right` and `top` over
  `bottom`.
- **Margins apply**, inside the space between the edges.

With no edge set, the node sits at the containing block's top left. CSS
would put it where it would have been in flow, its static position;
Gesso does not.

Absolute nodes are placed after the flow, as the CSS specification
orders it, because a block's box is final only once its in-flow children
are laid out. So a percentage offset resolves against a size that is
already known.

A block that changes size places its absolute nodes again, however deep
they are under it. A panel pinned to the window's corner from inside a
column of the app moves to the new corner on a resize, even though the
column between them keeps its box.

## Stacks align their children

A `<box>` puts every child at the same origin, which is why the factory
API calls it `Stack`. It takes the same `x` and `y` alignment props as a
row or a column, and a child overrides them with `selfX` and `selfY`:

```tsx
<box width={150} height={80} x="center" y="end" borderRadius={6} backgroundColor="controlBackground">
  <text text="Speckled mug" textStyle="label" />
  <box selfX="end" selfY="start" width={12} height={12} borderRadius={6} backgroundColor="primary" />
</box>
```

`stretch` skips a child that has its own size on that axis. A stretched
child is measured at the stack's size, so text in it wraps at the
stack's width.

A box's children start at its top left. A `<button>` is a stack too, and
its children start in its middle on both axes, as an HTML button's label
does. `x` and `y` override that, so a row that should fill the button
takes `x="stretch"`.

## What paints on top

Inside one `zIndex`, positioned children paint after their in-flow
siblings, which is CSS's rule and what lets the badge cover the card's
picture. `zIndex` reorders siblings: higher paints later and is hit
first, and equal values keep tree order.

The order is written during layout, not sorted when painting. When a
child of a node has a non-zero `zIndex`, layout records the paint order
on the parent, and both renderers and the hit tester read that one list,
the hit tester in reverse. So what is drawn on top is always what takes
the press.

## When to position

| You want                | Use                                                     |
| ----------------------- | ------------------------------------------------------- |
| A badge on a corner     | `position="absolute"` inside a `relative` box           |
| Layers at one origin    | A `<box>`, with `x`, `y`, `selfX` and `selfY`           |
| A header that holds     | [`position="sticky"`](/layout/sticky)                   |
| A panel beside a button | An [anchored overlay](/layout/positioning-and-overlays) |

An absolute node stays inside the tree that drew it, so its parent's
clip cuts it off. A menu, a popover or a dialog must escape that and be
placed against something else, which is what the overlay layer is for.

## What was checked

Twelve positioning cases and eleven stack cases in the layout
conformance suite are compared box for box with headless Chrome, with
each case's root made `relative` so the containing block is the same on
both sides. They agree to within a tenth of a pixel. They cover a
stretched node, a single edge, both edges on an axis, margins, a
containing block above static ancestors, an absolute node inside a flex
child, stack alignment, `selfX` and `selfY`, and text wrapped between
two edges. Chrome is the only browser they were taken from.

## Next

[Overlays and anchored placement](/layout/positioning-and-overlays)
floats a panel above the whole app, beside the button that opened it.
