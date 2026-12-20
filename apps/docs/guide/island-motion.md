---
description: 'Why a DOM island trails its box while it scrolls, how far it trails, and how a stand-in hides the lag.'
---

# When an island moves

A [DOM island](/guide/dom-islands)'s element is a frame or two behind
its box while the box moves. The canvas reaches the screen from the
render worker and the element from the main thread, and the two paths
do not synchronise. A frame or two after the box stops, the element is
over it again.

<LiveExample id="islandmotion" height="360" />

Scroll the list fast with a mouse wheel or a trackpad. The two tracking
widgets are DOM islands with a frame that the canvas draws. In the left
one the element's text slides inside its frame while the list moves. The
right one hides its element while it moves, and the canvas draws the text
in its place, so nothing slides.

## How far it trails

The element trails its box by as far as the box moves while its
placement crosses to the main thread, so a faster scroll trails
farther.

`pnpm check:islands`, which CI runs on every pull request and push to
`main`, measures this in headless Chrome. On the playground's islands
route, it scrolls with the wheel at two steady speeds, records the
composited frames and prints how far an element is behind its box. It
reports the lag and does not judge it, because a real display can show
a different number. It does judge that each field is over its box at
rest, after a scroll and after a resize, and that a focused field hides
its text while it moves.

Placements leave the render worker before it paints, so they reach the
main thread as early in the frame as they can. That keeps the lag as
short as the main thread allows. It cannot remove it.

## Stand-ins

A stand-in hides the element while it would drift, and the canvas draws
the island's children in its place. Give the island a `standIn` rule:

- `'moving'` hides the element while its box moves. The element comes
  back on the first still frame.
- `'unfocused'` hides it while it moves and also whenever it does not
  have focus.
- `'never'` always shows the element. It is the default.

The canvas draws the children under the element at all times. Bind
their visibility to `onStandIn`. With a rule other than `'never'`, it
reports `true` while the element moves, is covered or is hidden, and for
a few frames after the element shows again, so the island never blinks
empty. This is the widget in the example above:

<<< @/src/examples/IslandMotionExample.tsx#stand-in

`NativeInput` uses `'unfocused'` and draws its text on the canvas as
the stand-in. Only the field you type in shows its DOM text, so no
field drifts from its frame while a form scrolls.

A stand-in works when the canvas can draw what the element shows, or
something close enough for the frames it is hidden. For an element that
the canvas cannot draw, such as a map or a video call, the lag stays.
Keep such islands out of fast-scrolling content if you can.

## Next

[Testing](/guide/testing) mounts a component with no browser and queries
it by role and name, as an assistive technology does.
