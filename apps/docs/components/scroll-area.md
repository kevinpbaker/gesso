---
description: 'ScrollArea: scroll content that is taller than its box, with fades that show there is more and a button back to the top.'
---

# ScrollArea

`ScrollArea` scrolls content that is taller than its box, and shows
where it is. The bottom edge fades while there is more below, the top
edge fades once the content has moved, and far enough down a button
takes the reader back to the start. Use it for any list or page that
can be taller than the space it has.

<LiveExample id="scrollarea" height="380" />

<<< @/src/examples/ScrollAreaExample.tsx#scrollarea

## Starting at the end

A conversation reads from the bottom up, so the support thread in the
example starts at its newest message with `startAt="end"`. It stays at
the end as new messages arrive, until the reader scrolls away from it.

<<< @/src/examples/ScrollAreaExample.tsx#thread

## The props that matter

| Prop             | Type             | Default         | What it does                                                         |
| ---------------- | ---------------- | --------------- | -------------------------------------------------------------------- |
| `children`       | `UiChild`        | an empty column | What scrolls, laid out in a column at the area's width.              |
| `startAt`        | `'top' \| 'end'` | `'top'`         | Which end it opens at. At `end` it follows new content.              |
| `scrollY`        | `number`         | none            | Where it is scrolled to, in pixels, at the start and on each change. |
| `padding`        | `number`         | `0`             | Space around the content, inside the scroll bar.                     |
| `paddingX`       | `number`         | `padding`       | Space at the content's left and right.                               |
| `paddingY`       | `number`         | `padding`       | Space at the content's top and bottom.                               |
| `fade`           | `number`         | `24`            | How tall each fade is, in pixels. `0` turns them off.                |
| `fadeColor`      | `UiColorValue`   | `'background'`  | The colour the fades blend into: what the area sits on.              |
| `backToTopAfter` | `number`         | none            | Show the back-to-top button once scrolled this far, in pixels.       |
| `backToTopLabel` | `string`         | `'Back to top'` | The button's text and accessible name.                               |
| `backToTop`      | `UiChild`        | a `Button`      | Your own drawing of the button. The area makes it pressable.         |

It also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`. Give it a `height`, or a parent that gives it one:
an area as tall as its content has nothing to scroll.

## Padding goes inside

`padding` pads the content, not the area, as it does on a scroller on
the web. Let the area run to the edges of what holds it and give it the
padding the page would have had. The scroll bar then sits at the edge,
and the rows keep their distance from the sides. A page that pads
itself around the area puts the scroll bar that far in.

## The fades

Each fade is a band of `fadeColor` that thins to nothing, so it softens
what passes under it. Set `fadeColor` to the colour behind the area,
such as `surface` inside a [Card](/components/card), or the band shows
as a stripe of another colour. The fades come and go over the `fast`
duration of the [motion vocabulary](/appearance/motion).

## Back to the top

The button is a small tonal [Button](/components/button), unless
`backToTop` gives your own drawing, which the area wraps in a box that
takes the press, the focus and the name. Pressed, the area scrolls back
over the vocabulary's `slow` duration.

## Keyboard, focus and screen readers

- The area itself is not a tab stop and does not answer the arrow keys.
  What scrolls it from the keyboard is focus: `Tab` to a row's control
  that is out of view and the area scrolls to show it. See
  [Overflow and scrolling](/layout/overflow-and-scrolling#keys).
- A screen reader scrolls the area with its own commands and by reading
  on, with focus left where it is
  ([how](/access/the-mirror#elements-that-scroll)).
- The back-to-top button is a `button` named by `backToTopLabel`. It is
  a tab stop and in the semantics tree even before it fades in, so a
  keyboard reader meets it at the end of the area's content.
- The fades are not in the semantics tree and take no press.

## At a small width

The content is laid out at the area's width, so rows shrink with it.
Give long text in a row `maxLines` and `textOverflow="ellipsis"`, as the
customer names in the example have, so a row keeps its height.

## When to use something else

- Thousands of rows: [LazyList](/components/lazy-list) builds only the
  rows on screen.
- A large surface the reader pans and zooms in both directions:
  [Viewport](/components/viewport).
- Scrolling with no fades and no button: a plain `scrollview`. See
  [Overflow and scrolling](/layout/overflow-and-scrolling).

## Next

[Viewport](/components/viewport) pans and zooms a surface larger than
its box.
