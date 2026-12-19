---
description: Make every control work from the keyboard alone, from the keys the runtime handles to a keymap for a control you build yourself.
---

# Keyboard operability

Every control in a Gesso screen must work from the keyboard alone. The
runtime moves focus with Tab and presses a focused button with Enter or
Space; every component in `gesso-components` binds the rest of its own
keys. A control you build from elements binds its keys with `keymap`.

<LiveExample id="keyboard" height="240" />

<<< @/src/examples/KeyboardExample.tsx#feedback

Tab once to reach the stars, use the arrows to change the rating, then
Tab to **Send feedback** and press Enter. The spec beside the example
does the same with keys only.

## What the runtime does for you

| Key                 | What happens                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `Tab`, `Shift+Tab`  | Focus moves to the next or previous focusable node, in tree order, and wraps at both ends       |
| `Enter`, `Space`    | A focused `<button>`, or a node with `role="button"` or `role="link"`, gets a click             |
| Arrows, Page, Space | With nothing on the focused path to use them, they scroll the nearest scroll container          |
| Any other key       | Goes to the focused node and bubbles up, so a container can bind a key for everything inside it |

Your own listeners run first. A listener that calls
`preventDefault()` stops the runtime's handling of that key.

The focus order is the tree order, parents before children. There is
no `tabIndex`. To change the order, change the tree. Two properties
decide what is in it: `focusable` makes a node take focus, and
`tabStop={false}` keeps a focusable node out of the Tab order, so
only a click or code can focus it. A hidden or disabled subtree has no
stops. `FocusService.tabStops(within)` lists the stops in the order Tab
visits them.

With nothing focused, a key goes to the root, which is where an
application-wide shortcut lives. See
[shortcuts](/interaction/shortcuts) for those.

## Bind keys with a keymap

A control you build from elements gets Tab and nothing else. The
runtime does not know that an arrow key changes a rating, so the
control says so in a table:

```tsx
onKeyDown={keymap({ ArrowRight: () => rate(rating.value + 1), Home: () => rate(1) })}
```

`keymap` comes from `gesso-components`. A key in the table runs its
handler and consumes the event (`preventDefault` and
`stopPropagation`), so nothing above the control sees it. A key not in
the table goes on up the tree.

A table, not a `switch` in a handler, for two reasons:

- **It can be read and tested.** The keys a component page lists under
  "Behaviour" are that component's keymap.
- **It tells the shell which keys to keep.** In the render worker, the
  page has to decide whether to scroll before the worker answers. A
  `keymap` handler carries its keys, so the shell cancels an arrow or
  Space only when the focused control will use it.

A handler you write by hand says which keys it uses with `claimKeys`
from `gesso-core`, or the page scrolls under the control as well:

```tsx
onKeyDown={claimKeys(event => step(event), ['ArrowLeft', 'ArrowRight'])}
```

A node whose role uses those keys (a menu, a list, a grid, a slider)
claims them without being told.

## One tab stop per widget

A group of five stars, a tab bar or a list is one tab stop, and the
arrows move inside it. Five Tabs to get past a star rating is worse than
one Tab and an arrow. The library uses two shapes:

| Shape                          | How it works                                                                           | Components                                        |
| ------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------- |
| The choice follows focus       | The group has focus, and an arrow changes the choice                                   | `RadioGroup`, `Tabs`, the rating in the example   |
| An active item inside the list | The list has focus and keeps an index of the active row; a second key chooses that row | `Select`, `Menu`, `Tree`, `LazyList`, `DataTable` |

The focus ring goes on the node that has focus, which for both shapes is
the group or the list. The ring shows where the keyboard is. The chosen
or active item shows itself with its own colour. In the example, the
rating row carries `focusRing()` from `gesso-core`.

Each component page lists its own keys under "Behaviour": start with
[RadioGroup](/components/radio-group#behaviour) or [Select](/components/select#behaviour).

## Escape closes the overlay on top

Every overlay that takes the keyboard (a dialog, a menu, an open select)
traps focus while it is open. Escape is bound on the overlay's own
content, so it cannot reach a dialog underneath, because nothing
underneath can have focus. Closing for any reason gives the keyboard
back to the control that opened the overlay.

Two overlays never take focus. A `Tooltip` you could Tab into would be
a trap with no way out, and a `Toast` that took the keyboard would stop
what the person was doing. A screen reader reads both through their
role. See [focus and traps](/interaction/focus-and-traps) for how a trap
works.

## Test with keys, not presses

`gesso-testing` finds nodes by role and name, from the semantics tree,
and sends keys through the same controllers a real keyboard uses. A
control that a spec can find by role, a screen reader can find too.

<<< @/src/examples/KeyboardExample.spec.ts#keys

See [testing](/guide/testing) for the rest of the testing kit.

## Limits

- **`Select` marks its active option by colour only.** While its list
  is open, the platform hears which option is selected but not which
  one the arrows are on. `Combobox` and a searchable `Menu` name theirs
  with `activeDescendant`.
- **No screen reader has been run against it.** The keys on this page
  are covered by specs. What VoiceOver and NVDA make of them is untested;
  see [the mirror's limits](/access/the-mirror#limits).
- **Hit targets are exact rectangles.** Size controls for a finger,
  because a browser's extra slop is not there.

## Next

[Canvas2D and WebGPU](/rendering/canvas2d-and-webgpu) starts the
Rendering section: how the screen these controls live on is drawn.
For what a control says to a screen reader, go back to
[semantics](/access/semantics).
