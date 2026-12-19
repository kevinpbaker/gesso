---
description: Where a wheel or a finger goes when scroll containers are nested, how to stop it at a container's end, how scrolling is smoothed, and how a carousel rests on a card.
---

# Scrolling with the wheel and touch

A wheel or a finger scrolls the innermost container under the pointer
that has room to move, and passes what it cannot use to the container
around it. Two properties change that: `overscrollBehavior` stops the
pass at a container's end, and `scrollBehavior` turns smoothing off.
This page assumes [overflow and
scrolling](/layout/overflow-and-scrolling).

The page below scrolls, and so does the panel of orders inside it.
Scroll the panel to its last order and keep going: the page stays where
it is, because the panel sets `overscrollBehavior="contain"`. Scroll
outside the panel and the page moves.

<LiveExample id="scrollinput" height="320" />

<<< @/src/examples/ScrollInputExample.tsx#panel

## Where a wheel goes

A wheel event goes first to the node under the pointer, so a handler can
take it. `preventDefault()` on that event turns automatic scrolling off
for the whole subtree. Otherwise the runtime walks up from that node and
gives the delta to the first scroll container that can move in that
direction. A container that can move a little takes the delta and stops
at its end, so a fast flick stops at the end of a list rather than
jumping out to the page.

| Prop                 | Values                           | What it decides                                                                   |
| -------------------- | -------------------------------- | --------------------------------------------------------------------------------- |
| `overscrollBehavior` | `'auto'` (default), `'contain'`  | Whether a delta this container cannot use passes outwards or stops here           |
| `scrollBehavior`     | unset, `'smooth'` or `'instant'` | Whether a notched wheel animates this container (unset is `'smooth'`) or jumps it |

The default, `'auto'`, is right for a canvas inside a document: a list
that reaches its end gives the scroll back to the page around it. An
application that fills the window wants `'contain'` on its root, so
nothing outside it moves.

That application also wants the page itself to keep still. A scroll
handed back to a page that cannot scroll is still a gesture to the
browser: on a Mac it stretches the page and shows white behind it, or
takes a sideways swipe as Back. One CSS rule stops it, from before the
first frame:

```css
html,
body {
  overscroll-behavior: none;
}
```

The `create-gesso-app` templates include it.

## Smoothing

A mouse wheel with notches sends one large step per notch. The runtime
animates those steps, so the list glides rather than jumps. A trackpad
already sends a fine stream with its own momentum, and animating that
would put one curve over another, so a device that sends fine steps is
left alone. The runtime reads the delta's unit and the browser's
`wheelDeltaY` field, and smooths only when they show a notch.

Some events are ambiguous. Chrome on a Mac reports a trackpad's
`wheelDeltaY` as three times its pixel delta, so a 40 pixel step looks
like a notch. A mouse wheel never sends a step that does not look
notched, so once one arrives the wheel is taken to be fine-grained until
events stop for 400 ms, which covers a gesture and its momentum.

A trackpad also sends on its own clock, not the display's: at a steady
speed one frame gets two steps and the next gets one, or none. Applied
as they arrive, that reads as judder. As a browser does for a native
page, each frame instead moves the content to where the input will be
when the frame is shown, from the speed of the last few steps, never
more than a frame and a half ahead. A frame never moves against the
latest step, and against an edge the list stops and stays. Fractions of
a pixel add up, and what is drawn lands on a whole device pixel, so text
does not shimmer as a flick slows.

`scrollBehavior="instant"` turns smoothing off for a container, and a
reduced-motion preference lands each step in one frame.

Firefox reports a wheel in lines, three to a notch, and sometimes in
pages. The runtime converts both, so a notch moves a container about as
far in either browser. The notch classifier was checked by hand in
Chrome with a real mouse; the trackpad path and the Firefox conversion
are covered by specs and have not been watched on that hardware.

## Scrollbars

A container whose content overflows draws a thin thumb along the end
edge of each axis that overflows. It shows while the container scrolls
and fades out after. A press on the thumb drags it, a press on the track
beside a visible thumb moves one viewport towards the pointer, and
moving the pointer near an idle bar shows it. A hidden bar takes no
press, so a click reaches the content under it. `scrollbars="none"`
hides the bars of a container that something else scrolls.

## Fingers

A finger sends no wheel events, so touch has its own path. A pan that
nothing else claimed scrolls the container under it, the content
following the finger. A fast release keeps moving for a distance,
through the same smoothing a wheel uses, and when the innermost
container reaches its end the next one out takes over.

A control that owns its own drag, such as a slider or a split pane,
calls `stopPropagation()` on the pan so the list it sits in does not
scroll. A mouse drag never scrolls: in a scroll container it selects
text.

**Touch scrolling was not tried on a real touchscreen.** Specs cover it,
and it was exercised in Chrome's touch emulation, which cannot say how a
flick feels in the hand.

## Coming to rest on a card

A carousel should stop on a card, not between two, as CSS's
`scroll-snap-type` makes it. Give the container `scrollSnapType` and
each card `scrollSnapAlign`:

```tsx
<row overflow="scroll" scrollSnapType="mandatory" gap={16}>
  <Each of={products} by={product => product.id}>
    {product => (
      <box width={280} flexShrink={0} scrollSnapAlign="start">
        <ProductCard product={product} />
      </box>
    )}
  </Each>
</row>
```

When a scroll a person made ends (the wheel stops, a fling runs out, a
scrollbar or key scroll lands), the container glides to the nearest snap
point on each axis it scrolls. A card lines up its `start`, `center` or
`end` with the container's, and start and end follow the reading
direction. `'mandatory'` always snaps; `'proximity'` snaps only when the
nearest point is within a third of the container's size. An offset the
application writes through `scrollX` or `scrollY` is not snapped. A
nested scroll container keeps its own snap points.

## What the main thread decides

In a browser, scrolling is the compositor's job. Here the scroll chain,
the offsets and the scrollbars all live in the render worker, and the
main thread keeps one decision: whether to call `preventDefault()` on
the browser's wheel event. It must answer at once, inside the handler,
and the worker is a message away.

So the worker answers in advance. After each frame that changes it, it
reports which ways the scroll chain under the pointer can still move,
and whether anything scrolls at all, which sets the canvas's
`touch-action`. The main thread reads that when a wheel arrives. The
answer can be one frame old: just after a list reaches its end, one
notch may be held back, and just after it leaves its end, one may reach
the page. A browser makes the same trade on its compositor thread. With
the runtime on the main thread, the handler asks directly and nothing is
cached.

A list can also be scrolled by the page itself, on every frame the
display draws, rather than by the worker: see
[Scrolling on the page](/layout/page-scroll).

## Next

[Keeping your place](/layout/keeping-place) holds what the reader is
looking at still while the layout around it changes.
