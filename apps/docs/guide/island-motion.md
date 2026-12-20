---
description: 'Why a DOM island trails its box by one frame while it scrolls, how far it trails, and how a stand-in hides the lag.'
---

# When an island moves

A [DOM island](/guide/dom-islands)'s element is one frame behind its
box while the box moves. The canvas reaches the screen from the render
worker and the element from the main thread, and the two paths do not
synchronize. When the box stops, the element is exactly over it on the
next frame.

## How far it trails

Measured in headless Chrome with `pnpm check:islands`, which CI runs on
every pull request and push to `main`:

| Wheel input       | Scroll per frame | Element behind its box    |
| ----------------- | ---------------- | ------------------------- |
| 20 px every 16 ms | 6 px             | 6 px median, 8 px worst   |
| 80 px every 16 ms | 26 px            | 25 px median, 31 px worst |

In each case the element is 1.0 frame behind. The distance is the
scroll of one frame, so a faster scroll trails farther. A real display
can show a different number.

Placements leave the render worker before it paints, so they reach the
main thread as early in the frame as they can. That keeps the lag to
one frame. It cannot remove that frame.

## Stand-ins

A stand-in hides the element while it would drift, and the canvas draws
the island's children in its place. Give the island a `standIn` rule:

- `'moving'` hides the element while its box moves. The element comes
  back on the first still frame.
- `'unfocused'` hides it while it moves and also whenever it does not
  have focus.
- `'never'` always shows the element. It is the default.

The canvas draws the children under the element at all times. Bind
their visibility to `onStandIn`, so they show only while the element is
hidden:

```tsx
const standingIn = internalState(false);

<Island
  of={StoreMap}
  props={{ lat, lng }}
  standIn="moving"
  onStandIn={showing => (standingIn.value = showing)}
  width={percent(100)}
  height={320}
  label="Store map">
  <column
    width={percent(100)}
    height={percent(100)}
    x="center"
    y="center"
    backgroundColor="surfaceSunken"
    opacity={computed(() => (standingIn.value ? 1 : 0))}>
    <text text="Store map" textStyle="body" color="textMuted" />
  </column>
</Island>;
```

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
