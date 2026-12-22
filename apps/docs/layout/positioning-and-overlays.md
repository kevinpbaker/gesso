---
description: Open a panel above the whole app beside the node that opened it, have it flip and shift at the edge, and follow its anchor as the page moves.
---

# Overlays and anchored placement

A menu, a popover, a dialog and a toast have to escape the box that
opened them: they float above the whole app, unclipped by any parent.
They live in the overlay layer, and an entry there can name an `anchor`,
a node to sit beside. The engine places the entry against that node,
flips it to the other side when there is no room, and moves it whenever
the anchor moves.

Press "Details" on an order below. The panel opens under its button,
lined up with the button's end edge. Near the bottom of the list there
is no room below, so the panel opens above. Scroll the list with a panel
open, and the panel stays with its button.

<LiveExample id="position" height="320" />

<<< @/src/examples/PositionExample.tsx#anchored

This page builds on [positioning a box](/layout/positioning). Use the
components first: `Menu`, `Popover`, `Select`, `Dialog`, `Tooltip` and
`Toast` are built on this layer and add focus, dismissal and the
keyboard. Come here when you are building something they do not cover.

## Anchored placement

An absolute node given an `anchor` is placed beside that node instead of
by its edges. These props say how:

| Prop                 | Type                      | What it does                                                                                         |
| -------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `anchor`             | `UiNode`                  | The node to sit beside. Edge offsets are ignored while it is set                                     |
| `placement`          | see below                 | The side, and the alignment along it. Default `bottom`                                               |
| `anchorOffset`       | `number`                  | The gap between the two boxes. Default 0                                                             |
| `anchorAlignOffset`  | `number`                  | Along the anchor's edge from a `-start` or `-end` alignment: in, or out past it when negative        |
| `anchorRect`         | `{ x, y, width, height }` | A part of the anchor to sit beside, in the anchor's own coordinates, instead of all of it            |
| `anchorWidth`        | `boolean`                 | Lay the node out as wide as its anchor, as a field's dropdown is. No wider than its containing block |
| `placementFallbacks` | `string[]`                | Placements to try in order when the node does not fit on its side                                    |

`placement` is `'top'`, `'bottom'`, `'left'` or `'right'`, each also
with `-start` or `-end`. A bare side centres the node on the anchor;
`-start` lines up their leading edges and `-end` their trailing ones.
`anchorRect` is what puts a list under the word being typed in a field
as wide as the page: see [putting something at the
caret](/components/text-input-caret#putting-something-at-the-caret).

Two adjustments then run, as in Floating UI:

- **Flip.** When the node does not fit on its side and the opposite side
  has more room, it moves there. A node that fits on neither side goes
  to the one with more room.
- **Shift.** Along the other axis, the node is clamped to its containing
  block, so it slides along the anchor rather than hanging off the edge.

Both are decided inside the layout engine, so there is never a frame
with the panel beside where its button used to be.

### Following the anchor

An anchor that moves takes its overlays with it, whatever moved it: the
list scrolled, its own offsets changed, or something above it in the
flow grew. The engine keeps an index of which overlays each anchor
carries, and after a frame in which an anchor's box moved, or a
[sticky](/layout/sticky) anchor's hold changed, it places those overlays
again. A frame in which nothing moved places none, so an open overlay
that is idle costs nothing.

The anchor and the overlay may be under different scroll containers. The
engine adds up the scroll offsets and sticky shifts above each one
before comparing them, so placement and the flip both read where the
anchor is seen.

If a panel of your own does not follow its anchor, the anchor probably
never reached it. A `ref` fires after the component's body has run, so a
node read from a plain variable while the body runs is `null`. Read it
when the panel opens, as the example does, or hold it in a cell.

## The overlay layer

Every runtime registers an `OverlayService` and mounts an `OverlayLayer`
above the app root: one absolute box over the viewport at `zIndex` 1000,
with `hitTestable: false`, so with nothing open it takes no input.

Components do not build overlay nodes themselves. `useOverlay(ctx,
name)` from `gesso-components` returns a handle for one entry:
`show(content, options)`, `hide()`, `isOpen()`, and `open`, an
Observable to bind to. It closes the entry when its component unmounts,
so an overlay cannot outlive what opened it.

| Option                  | What it does                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------- |
| `anchor`                | The node to open beside, with `placement`, `fallbackPlacements` and `offset`                      |
| `anchorRect`            | A part of the anchor to open beside; a value or an Observable that moves the entry while open     |
| `placement`             | The side of the anchor and the alignment along it. `start` and `end` follow the reading direction |
| `top`, `right`, …       | Offsets from the viewport's edges, for an entry with no anchor                                    |
| `start`, `end`          | Offsets from the viewport's reading edges: `start` is the right in right-to-left text             |
| `center`                | `'x'`, `'y'` or `'both'`: keep an unanchored entry in the middle of the viewport                  |
| `dismissOnOutsidePress` | Put a backdrop underneath that closes the entry                                                   |
| `modal`                 | Put the backdrop underneath even when it does not close the entry, so the page takes no press     |
| `scrim`                 | Dim the page under the backdrop. On by default for a modal entry                                  |
| `environment`           | A node whose theme, text style and reading direction the entry keeps. Default the anchor          |
| `zIndex`                | Order among open entries. Later entries paint on top by default                                   |

**An entry inherits nothing from the tree that opened it.** The layer is
above the app root, far from the component that asked, so a menu opened
in a dark panel would come out light. `environment` fixes that, and the
node to pass is usually the trigger. The entry keeps following that node
while it is open: a dialog that is open when the system turns dark turns
dark with the page.

**`start` and `end` are reading edges.** The engine's `placement` above
is physical, but an entry's follows the reading direction of its
`environment`, so `bottom-start` lines up with the anchor's right edge
in right-to-left text. `left` and `right` stay physical.

**A backdrop closes on the wheel as well as on a press.** A backdrop has
to swallow the wheel, and a menu that stopped scrolling would feel
stuck, so scrolling closes it, as native menus do. An entry with no
backdrop, such as a tooltip, stays open and follows its anchor through
the scroll.

**A modal entry covers the whole app**, whatever `zIndex` a panel in the
app has, because the app root is the layer's sibling. A press beside a
modal lands on its backdrop. `Dialog` sets `modal`, so a dialog that
cannot be dismissed still keeps the page from presses, and its backdrop
is dimmed with the theme's `scrim`.

**An `OverlayScope` keeps its overlays inside it.** A subtree wrapped in
`OverlayScope` has a layer of its own, and `useOverlay` opens in the
nearest scope above it. A dialog there centres and dims in the scope, a
menu flips to stay inside it, and both are clipped, transformed and
scrolled with it. It is for a screen drawn inside another tool, such as
a design tool's player:

```tsx
<box width={390} height={844} overflow="hidden" transform={scaled}>
  <OverlayScope>
    <CheckoutScreen />
  </OverlayScope>
</box>
```

Escape closes the topmost overlay and nothing under it. Every overlay
that takes the keyboard traps focus, so the key cannot reach one below.
`Tooltip` and `Toast` never take focus.

## What was checked

The conformance cases do not compare anchored placement with Chrome's
CSS anchor positioning, so engine specs cover it: each side and alignment, the offset, a
flip on each axis, a shift, a part of an anchor, and following an anchor
through a scroll, a sibling that grew, its own offsets and a sticky
hold. Further specs count the placements a frame makes: following an
anchor costs that overlay's placement only, and a frame that moves
nothing places no overlay. The spec beside the example checks what this
page says of it: the panel opens under its button, flips above near the
bottom, and follows the button through a scroll.

## Next

[Virtualization](/layout/virtualization) stops a long list paying for
the rows it is not showing.
