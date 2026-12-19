---
description: How a press, a hover or a key reaches your handler, from the hit test that picks a node to the bubble that carries the event up the tree.
---

# Pointer and keyboard events

A canvas is one DOM element, so the browser can say only that something was pressed and where. Gesso does the rest: it finds the node under the point, delivers the event to it, and carries it up the tree, as the DOM does. A key goes to the focused node and climbs the same way.

The bowl shelf below is built from those rules. Press a bowl's name and the row chooses it. Press a star and it saves the bowl without choosing it. Press the list, then use the arrow keys.

<LiveExample id="pointer" height="300" />

<<< @/src/examples/PointerExample.tsx#row

## Handlers are props

A handler is a prop named `on` and the event in PascalCase. Every event, from the platform or made by the framework, goes through one dispatcher:

| Group    | Handlers                                                                                                  |
| -------- | --------------------------------------------------------------------------------------------------------- |
| Pointer  | `onPointerDown`, `onPointerUp`, `onPointerMove`, `onPointerCancel`, `onPointerEnter`, `onPointerLeave`    |
| Press    | `onClick`, `onDoubleClick`, `onContextMenu`, `onLongPress`                                                |
| Gestures | `onPanStart`, `onPanMove`, `onPanEnd`, `onDragStart`, `onDragMove`, `onDragEnd`, `onPinchStart`, and more |
| Wheel    | `onWheel`                                                                                                 |
| Keyboard | `onKeyDown`, `onKeyUp`                                                                                    |
| Focus    | `onFocus`, `onBlur`                                                                                       |
| Editing  | `onBeforeInput`, `onInput`, `onSelectionChange`, `onPaste`, the three `onComposition` events              |

A misspelt handler, such as `onClicked`, fails the type check. At run time, a console warning names the prop and suggests the nearest real one.

[Touch and gestures](/interaction/touch-and-gestures) covers the gesture events, and [text editing and IME](/interaction/text-editing-and-ime) covers the editing events.

## What a pointer event carries

| Field           | What it is                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------- |
| `x`, `y`        | The point in canvas pixels from the top left of the surface: the coordinates layout uses    |
| `buttons`       | The pressed-button bitmask, as the DOM reports it                                           |
| `modifiers`     | `{ ctrl, shift, alt, meta }`, on keyboard and wheel events too                              |
| `pointer`       | `{ id, kind }`: `kind` is `'mouse'`, `'pen'` or `'touch'`, and `id` tells two fingers apart |
| `target`        | The node the hit test found                                                                 |
| `currentTarget` | The node whose handler is running now                                                       |

In the example, a press on "Fog bowl" has the text as its `target` and the row as its `currentTarget`. The text has no handler, so the row hears the press on its way up.

## Who gets the press

The hit test walks the tree in the reverse of paint order: the last child first, and children before their parent. The first box that holds the point wins. On the way it follows what moved a box on screen: a clipping container rejects a point outside it, a scroll container shifts the point by its offset, and a transformed node tests the point in its own rotated or scaled space.

Four props take a node out of the walk:

| Prop                             | Effect                                                          |
| -------------------------------- | --------------------------------------------------------------- |
| `disabled`                       | The node and its subtree are inert: no press, no focus, no keys |
| `pointerEvents="none"`           | The node and its subtree are skipped                            |
| `hitTestable={false}`            | The node itself is skipped; its children can still take a press |
| `visible={false}`, `opacity={0}` | The subtree is skipped, as the renderer paints none of it       |

Use `hitTestable={false}` on a decorative layer that sits over content, such as a gradient over a list or an overlay that holds a toolbar. As in CSS, a child's `pointerEvents="auto"` takes presses again under a `"none"` ancestor.

## A larger target than the box

A finger needs about 44 pixels, and a star or a checkbox drawn smaller is hard to hit on a phone. `hitSlop` grows the area that takes a press without growing the box, as it does in React Native:

```tsx
<button label="Star Fog bowl" width={20} height={20} hitSlop={12} />
<box width={24} height={24} hitSlop={{ top: 12, bottom: 12 }} />
```

One number grows every side. An object grows only the sides it names. The star in the example is laid out at 20 pixels and takes a press anywhere in a 44 pixel square.

- The slop belongs to the node, not to its children.
- A clipping ancestor still clips it.
- A sibling painted later wins where the two overlap.
- Hover and the cursor use the same test, so they follow the slop too.

## From press to click

A press belongs to the node it started on. Until the release, every move and the up go to that node, even when the pointer leaves its box, so a slider keeps its own drag. While one finger holds a press, a second finger cannot take it over.

A `Click` fires on release when the press moved no more than 4 pixels (10 for a finger), no handler called `preventDefault()` on the `pointerdown`, and no gesture claimed the press. A second click on the same node within 500 ms and 4 pixels is also an `onDoubleClick`. A `pointercancel` ends the press without a click.

## Propagation

Dispatch follows the DOM: a capture phase from the root down to the target's parent, the target's own handlers, then a bubble phase back up to the root.

| Call                         | What it does                                            |
| ---------------------------- | ------------------------------------------------------- |
| `stopPropagation()`          | Ends the current phase and skips the phases after it    |
| `stopImmediatePropagation()` | Also skips the other handlers on the current node       |
| `preventDefault()`           | Cancels what the framework would do next for that event |

The star calls `stopPropagation()`, so its press never reaches the row. What `preventDefault()` cancels depends on the event: on a `pointerdown`, the click and focus on press; on a `pointermove`, the gesture; on a wheel, the scroll; on a `keydown` for Tab, the focus move.

`onFocus`, `onBlur`, `onPointerEnter` and `onPointerLeave` do not bubble, as in the DOM. A handler that throws is reported, and the event goes on to the other handlers.

## Hover and the cursor

When the node under a resting pointer changes, `onPointerLeave` and `onPointerEnter` fire on the boundary between the old and new ancestor chains. A move from a row's name to its star stays inside the row, so the row does not leave and enter again.

Hover is state, not paint. Nothing changes colour on hover unless you say so: the shelf sets the row's `backgroundColor` from a `computed` over the hovered id. The [`interactive` modifier](/interaction/modifiers) does the same for a single control.

`cursor` inherits as in CSS: a node's own value, or else the nearest ancestor's. An editable shows the text cursor without being asked. A finger's hover ends when it lifts. A mouse keeps its hover.

## Where a key goes

A key goes to the focused node and bubbles from there. With nothing focused, it goes to the application's root, so a handler there can answer Escape at any time. A press focuses the nearest focusable node at or above the point. In the example, pressing a bowl's name focuses the list, and the list's `onKeyDown` then hears the arrow keys.

When no handler called `preventDefault()`, the runtime applies its own defaults, in this order:

1. The Menu key or Shift+F10 asks the focused node for its [context menu](/components/context-menus).
2. The focused editable's editing keys.
3. [Find](/interaction/find): the find shortcut opens it and Escape closes it.
4. The canvas [text selection](/interaction/selection): copy, select all, or clear.
5. Enter or Space presses a focused button.
6. The scroll keys move the scroll container around the focused node.
7. Tab and Shift+Tab move focus.

An application that fills the page loads with focus on the page's body, so its keys do nothing until the first press. `createApp({ pageKeys: true })` sends a key pressed while nothing on the page has focus to the app, and gives the canvas focus. The `create-gesso-app` templates turn it on. An app that shares its page leaves it off.

What is focusable, the Tab order and focus traps are on [focus and traps](/interaction/focus-and-traps). The keyboard contract that every component keeps is on [keyboard operability](/access/keyboard).

## What the shell does

In a worker app the hit test and every handler run in the render worker. The main thread forwards each event with its DOM timestamp, captures the pointer on a press, and mirrors the cursor onto the canvas. Some browser defaults must be cancelled before the worker can answer: Tab, select all, the Menu key and the scroll keys the focused node uses. The worker tells the shell ahead of time which keys those are, so a key the app does not use still scrolls the page. [Workers](/guide/workers) covers the split.

## Next

[Touch and gestures](/interaction/touch-and-gestures) builds on the press: pans, long presses, drags and pinches.
