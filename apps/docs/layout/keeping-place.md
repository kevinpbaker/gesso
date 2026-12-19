---
description: Keep the focused node, or any node you name, where it is on screen while the layout around it changes.
---

# Keeping your place

When content above what a person is reading grows, everything below it
moves down, and they lose their place. Gesso holds the focused node
still for you, and `ScrollService.keepInPlace(node)` holds any other
node through a change you are about to make. Both work by scrolling the
containers above the node by as much as the layout moved it.

Press "Show earlier orders" below. Eight older orders arrive above the
ones on screen, and the order that was at the top stays where it was:
the feed scrolls down by eight rows in the same frame.

<LiveExample id="keepingplace" height="300" />

<<< @/src/examples/KeepingPlaceExample.tsx#feed

## The focused node holds by itself

When a layout moves the focused node inside its scroll container (a list
of errors above it grew, a section above it opened), the container
scrolls by the same amount, vertically, before the frame paints. The
field being typed in stays under the caret and under the pointer. This
is CSS's `overflow-anchor`, applied to the focused node only, and only
while it is in view: a node scrolled out of sight, or no focus at all,
leaves the offset alone. A container cannot scroll past its ends, so
content that shrinks at the very top of a list still moves what is below
it.

### Opting out with `overflowAnchor`

A node that keeps its own drawing still opts out with
`overflowAnchor="none"`, as in CSS. The usual case is a canvas that
grows up or left while it has the keyboard: its box moves up by what it
grew, it draws its shapes that much lower, and on screen nothing moves.
Held by the anchor as well, the container would scroll and carry the
shapes down.

```tsx
<box focusable overflowAnchor="none" top={top} height={height}>
  {/* draws its shapes `grownAbove` lower, so they keep their place */}
</box>
```

| Set it on                           | What it opts out                    |
| ----------------------------------- | ----------------------------------- |
| The focused node                    | That node                           |
| A node between it and its container | Every focused node inside that node |
| The scroll container                | Every focused node it scrolls       |

Prefer the narrowest place, so the rest of the container still holds its
fields. Where CSS would then anchor on some other node, Gesso anchors
nothing for that layout.

## Holding any node: `keepInPlace`

Call `keepInPlace` just before the change that would move a node. After
the next layout, the scroll containers above the node scroll by however
far the layout moved it, **on both axes**, the innermost first, passing
what it cannot make up to the next one out.

It is for a click that changes the layout around what was clicked: a
panel folds away beside it, a column re-centres, an inspector opens.
Without a hold, the thing the person clicked slides out from under the
pointer, and their next click lands on whatever slid in.

```tsx
const scroll = ctx.inject(ScrollService);

function openInspector(drawing: UiNode, pointer: { x: number; y: number }): void {
  // `at` is a point in the node's own box, so the shape under the
  // pointer on a canvas that paints its own shapes stays under it.
  scroll.keepInPlace(drawing, { at: pointer });
  inspectorOpen.value = true;
}
```

| Option | Default      | What it does                                                                                        |
| ------ | ------------ | --------------------------------------------------------------------------------------------------- |
| `at`   | the top left | The point to hold, in the node's own box                                                            |
| `for`  | one frame    | Milliseconds to keep holding, so a panel that animates shut over several frames is held on each one |

It returns a function that lets go early. A hold makes up only what a
layout moves: a scroll the person makes during a timed hold is theirs
and stays. `overflowAnchor` does not affect it.

Like the focused node, a held node cannot be kept still past a
container's ends. A node in a column that fits its view, with nothing to
scroll, still moves. Where holding matters more than a tidy edge, give
the column room to scroll, such as padding at its ends.

## Through a transform

Both holds go by where a node is drawn, not where it is laid out.
Content under a `transform`, such as a page laid out at full size and
drawn at 200%, is laid out as if at zoom 1 while its container scrolls
in the space it draws in. The caret, the focused node and a held node
are carried through every transform between them and their container
first, so a field low on a zoomed page is found where it is on screen.

## Next

[Sticky positioning](/layout/sticky) is the other half of a scroll
container: a header that holds at its edge while its rows travel under
it.
