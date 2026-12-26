---
description: How a press becomes a tap, a pan, a long press or a drag, how a finger differs from a mouse, and how a finger scrolls, pinches, asks for a menu and swipes something away.
---

# Touch and gestures

Every press resolves to at most one gesture: a tap, a pan, a long press or a drag. A finger arrives through the same pointer events as a mouse, but it moves more during a tap, it has no hover once it lifts, and it scrolls a list by dragging the content, because it has no wheel.

The support inbox below is a phone screen. Drag the list with a finger, or with touch emulation in your browser's developer tools, to scroll it. Tap a conversation to open it. Hold one to mark it.

<LiveExample id="gestures" height="420" />

<<< @/src/examples/GesturesExample.tsx#row

Every pointer event carries `pointer.kind`, which is `'mouse'`, `'pen'` or `'touch'`, and the gestures carry it too. [Pointer and keyboard events](/interaction/pointer-and-keyboard) covers how an event reaches a handler.

## One press, one gesture

| The press                                | What it becomes                          |
| ---------------------------------------- | ---------------------------------------- |
| Moves past the slop before the hold time | `onPanStart`, `onPanMove`, `onPanEnd`    |
| Holds still for 500 ms                   | `onLongPress`, once                      |
| Holds still, then moves                  | `onDragStart`, `onDragMove`, `onDragEnd` |
| Neither, and is released                 | No gesture, and an `onClick`             |

Gestures go through the same dispatcher as a `pointerdown`, so a container stops a gesture the same way it stops a press. A click fires only when no gesture claimed the press, so a pan never ends in a click: the row a finger scrolled from is not opened.

| Threshold       | Mouse or pen | Finger |
| --------------- | ------------ | ------ |
| Click allowance | 4 px         | 10 px  |
| Gesture slop    | 8 px         | 12 px  |
| Long press hold | 500 ms       | 500 ms |

Both are wider for a finger. A finger's contact point moves as it flattens and lifts, so a 4 pixel allowance misses about every other tap. At an 8 pixel slop, a deliberate long press drifts into a pan before the hold time ends. The click allowance is measured on each axis from the press point. The slop is a straight-line distance.

## A drag is a long press first

A **drag is a long press followed by a move**, and a plain press-and-move is a **pan**. A slider thumb, a divider or a card that moves at once all listen for pans. A control that listens for `onDragMove` sits still for half a second and then works.

`draggable()` uses the pan by default. `draggable({ start: 'longPress' })` uses the long press, for a list item that a finger picks up after a hold, so that a quick swipe still scrolls the list. The movement is a `transform`, so the node's layout and its neighbours do not move. [Drag and drop](/interaction/drag-and-drop) makes the drag land somewhere.

A widget that owns its gesture calls `stopPropagation()`. That is how it keeps the gesture from the scroller below.

## A finger scrolls, and a mouse does not

Nothing in the inbox asks to be scrolled. The runtime's touch scroller listens for pans at the root, in the bubble phase, so it gets a pan only when nothing below claimed it.

- **The content follows the finger.** Drag up, and the content moves up.
- **The container is chosen on every move.** A list at its end hands the rest of the gesture to the page around it, without the finger lifting.
- **Each axis is asked on its own.** A surface that overflows both ways drags diagonally, and keeps taking the axis that still has room.
- **A flick coasts.** The distance comes from the speed over the last 100 ms, and each axis coasts only if it passed the fling threshold.
- **Scrolling shows the scrollbars**, because a finger never hovers near them.

This is touch only. A mouse drag in a scroll container selects text, and a pen is used for the same precision. The example's spec makes one drag with a finger and one with a mouse, and only the finger scrolls. Overscroll does not bounce: the offset stops at the end of the content.

## The end of a gesture carries its speed

`onPanEnd` and `onDragEnd` get a `UiGestureEvent` whose `velocityX` and `velocityY` are the release speed in pixels per second, the unit a spring's `velocity` takes. `draggable` passes the same pair to `onEnd`. Without it, a card thrown across the screen stops dead when the finger lifts.

## Two fingers: pinch and rotate

When a second finger lands, the first gesture **ends where it is**: a `draggable` mid-drag gets a real `onPanEnd`, and no click follows. Until a finger lifts, the pair sends `onPinchStart`, `onPinchMove` and `onPinchEnd`:

| Field                         | What it is                                             |
| ----------------------------- | ------------------------------------------------------ |
| `scale`, `rotation`           | Since the second finger landed. Rotation is in degrees |
| `scaleDelta`, `rotationDelta` | The change since the previous event                    |
| `x`, `y`                      | The midpoint between the fingers                       |
| `translateX`, `translateY`    | How far the midpoint moved since the previous event    |

A pinch starts only once the fingers have moved 5 per cent apart or 4 degrees round, so a two-finger pan does not report a scale of 1.02. A third finger is ignored. The framework does not zoom anything itself. The [`pinchable`](/interaction/modifiers) modifier does, and keeps the point under the fingers still:

```tsx
<Image src={photo} rootModifiers={[pinchable({ maxScale: 6 })]} />
```

Ctrl with the wheel zooms it too, because that is how a trackpad pinch reaches a browser.

## Asking for a menu

A finger has no second button, so a hold asks for the commands that apply to something. An `onContextMenu` follows the `onLongPress` at the same point, unless the `onLongPress` handler called `preventDefault()`, which a node that is picked up on a hold does. A finger held on selected text leaves it selected, so the menu can copy it. A mouse's secondary button sends `onContextMenu` at once, with no press, so nothing is dragged or focused. The `contextMenu` modifier and [ContextMenus](/components/context-menus) open a menu from it, and the Menu key and Shift+F10 ask the same way.

## Swipe to dismiss

`swipeToDismiss` is a drag with a release that decides: a toast flicked aside, a sheet pushed back down.

```tsx
<row modifiers={[swipeToDismiss({ direction: 'right', fade: true, onDismiss: () => archive(conversation.id) })]}>
```

| Option      | Default                 | What it does                                                  |
| ----------- | ----------------------- | ------------------------------------------------------------- |
| `direction` | required                | `'left'`, `'right'`, `'up'` or `'down'`                       |
| `distance`  | half the element's size | Past this, a release dismisses                                |
| `velocity`  | 500 px/s                | Faster than this, a release dismisses however short           |
| `spring`    | `snappy`                | Brings the element back from a swipe that fell short          |
| `handle`    | anywhere on it          | A `dragHandle` name: only that band starts the swipe          |
| `onDismiss` | required                | Told on dismissal. Return `false` to spring it back after all |
| `onSwipe`   | unset                   | Hears the distance as it moves, to fade a backdrop with it    |

A sheet whose content scrolls gives the swipe a `handle` and marks the band at its top with `dragHandle` and the same name. A swipe that starts on the content is left to the scroller. [`Drawer`](/components/drawer) and [`Toast`](/components/toast) take `swipeToDismiss` as a prop.

## Hover belongs to a mouse

A finger's hover ends when it lifts, because the finger is no longer anywhere. Otherwise a tap would leave the tapped row lit. A mouse keeps its hover. While one finger holds a press, a second finger cannot take it over; it can only start a pinch.

## What the shell prepares

| Setting                       | What it stops                                                                                                                                                                          |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `touch-action: none`          | The browser panning or zooming the page under the app, while the app has something to scroll. With nothing to scroll it is `auto`, so a finger scrolls the page around an embedded app |
| `user-select: none`           | The page's own selection fighting the canvas selection                                                                                                                                 |
| `-webkit-touch-callout: none` | A long press raising the iOS callout menu                                                                                                                                              |
| `-webkit-tap-highlight-color` | A tap flashing a grey box                                                                                                                                                              |

The shell also captures the pointer on each press, so a drag that leaves the canvas still arrives, from a mouse as from a finger.

## Limits

- **Not checked on a physical touchscreen.** Unit specs cover the scroller, the recognizer and the pinch. `pnpm check:touch` drives real touch contacts through Chrome's DevTools protocol at a scroll view and checks sideways, diagonal and spent-axis scrolling. Neither is a hand on glass, and the two `-webkit-` settings do nothing in Chrome.
- **Scrollbars are sized for a mouse:** 6 px thick, with a 16 px reveal zone. A finger drags the content instead.
- **There is no touch adjustment.** A tap just outside a small control misses it. Size controls for a finger, or grow their target with [`hitSlop`](/interaction/pointer-and-keyboard#a-larger-target-than-the-box).

## Next

[Drag and drop](/interaction/drag-and-drop) gives a drag somewhere to land.
