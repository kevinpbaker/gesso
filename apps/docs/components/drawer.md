---
description: 'Drawer: a panel that slides in from an edge of the window, modal or beside the page, with its props, keys, semantics and the motion it uses.'
---

# Drawer

`Drawer` is a panel that slides in from an edge of the window. Use it
for work that belongs beside the page rather than in the middle of it:
filters for a list, the details of a row, or navigation on a phone.

<LiveExample id="drawer" height="320" />

<<< @/src/examples/DrawerExample.tsx#drawer

Press Filters and Tab a few times: focus stays on the close button, the
two checkboxes and Apply. Escape slides the drawer out and Filters has
the keyboard again. Press a conversation: its details come in from the
other edge, nothing is dimmed, and a press on another conversation
shows that one instead.

## Modal or beside the page

A modal drawer, the default, behaves as a [dialog](/components/dialog)
at an edge. The page behind it is dimmed with the theme's `scrim` and
takes no press or wheel. Tab cycles inside the drawer, and closing it
gives the keyboard back to what held it before.

`modal={false}` is a panel beside the page. Nothing is dimmed or
trapped, and the page goes on taking presses and keys. Focus moves into
the drawer when it opens, and Tab goes on from the drawer to the rest of
the window. Escape closes it only while focus is inside it. Closing
hands focus back to the opener only when focus was still in the drawer,
so a reader who has moved on keeps their place.

A drawer opened from inside a dialog traps over the dialog's trap.
Escape closes the drawer and not the dialog, and the keyboard goes back
to the button in the dialog that opened it.

## Controlled or not

Pass `open` and the application owns it: the drawer reports a close
through `onOpenChange(false)` and stays open until `open` is written
back. A screen with unsaved changes can refuse that way. Pass
`defaultOpen`, or neither, and the drawer owns its state and still
reports each close. Passing both throws, as in every control here.

A drawer that goes because its component unmounted does not report a
close, because the parent that would hear it is going too.

## Edges and size

`start` and `end` are the edges a line of text starts and ends at, not
left and right. In right-to-left text, `start` is the right edge, and
the drawer lays out its content right to left too. `top` and `bottom`
have nothing to mirror.

The drawer is pinned to its edge and stretched along it. Across, it is
`size`, but never more than the window: a 480 pixel drawer on a 375
pixel phone is 375 wide. Content longer than the window scrolls under
the title, which stays where it is.

## Props

| Prop             | Type                                    | Default   | What it does                                                                                         |
| ---------------- | --------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------- |
| `open`           | `boolean`                               | none      | Whether it is open. Given, the application owns it.                                                  |
| `defaultOpen`    | `boolean`                               | none      | Whether it starts open, for a drawer that owns its own state. Not with `open`.                       |
| `onOpenChange`   | `(open: boolean) => void`               | none      | Called with `false` when the person closes it: Escape, the close button, or the dimmed page.         |
| `onClose`        | `() => void`                            | none      | Called alongside `onOpenChange(false)`, under the name `Dialog` uses for the same request.           |
| `side`           | `'start' \| 'end' \| 'top' \| 'bottom'` | `'start'` | The edge it comes in from. `start` and `end` are reading edges. Read when it opens.                  |
| `size`           | `number`                                | `320`     | Width for `start` and `end`, height for `top` and `bottom`, never more than the window.              |
| `modal`          | `boolean`                               | `true`    | Dim the page, keep it from presses, and trap the keyboard. Read when it opens.                       |
| `dismissible`    | `boolean`                               | `true`    | Escape, the close button and a press on the dimmed page close it. Off removes all three.             |
| `title`          | `string`                                | `''`      | Drawn at the top, and the accessible name unless `label` is given.                                   |
| `description`    | `string`                                | `''`      | Drawn under the title, and carried on the record as the description.                                 |
| `label`          | `string`                                | `''`      | The accessible name, for a drawer with no visible title.                                             |
| `content`        | `UiChild`                               | empty row | The body. It scrolls when it is longer than the room there is. Read when it opens.                   |
| `swipeToDismiss` | `boolean`                               | `false`   | A swipe towards its edge closes it, the dim following. Only while `dismissible`. Read when it opens. |

A drawer takes none of the shared layout props, because nothing is
drawn where it is written: it draws into the
[overlay layer](/layout/positioning-and-overlays#the-overlay-layer),
with the theme of the tree it was written in. `side`, `size`, `modal`
and `content` are read when it opens, so a change shows on the next
opening. `title` and `description` follow a cell while it is open. The
full list is in the [API reference](/reference/api).

## Sliding in and out

The drawer slides on a transform, so each frame of the movement costs a
repaint and no layout, and the dim fades with it. When it closes, it
slides out first and is then removed. While it slides out it is
`disabled`, so nothing in it takes a press or the keyboard. Opened again
during the slide, it turns round where it is. Under reduced motion it is
there at once, and gone at once.

With `swipeToDismiss`, a swipe towards its edge pushes it away. Past
half its size, or flicked, it closes as Escape would; short of that it
springs back. It is off by default, because otherwise a drag inside the
drawer's content would close it.

## Keyboard

| Key         | What it does                                                                       |
| ----------- | ---------------------------------------------------------------------------------- |
| `Escape`    | Closes it, when `dismissible`. Bound on the drawer, so only while focus is inside. |
| `Tab`       | Modal: the next focusable inside, wrapping. Not modal: the next in the window.     |
| `Shift+Tab` | The same, backwards.                                                               |

Tab is the focus manager walking the trapped scope when the drawer is
modal, and the whole window when it is not. A modal drawer puts focus
on its first control as it opens, which with `dismissible` on is the
close button. [Focus and traps](/interaction/focus-and-traps) explains
the trap.

## What a screen reader hears

| What        | Value                                                                  |
| ----------- | ---------------------------------------------------------------------- |
| Role        | `dialog`, on the panel                                                 |
| Name        | `label`, or `title` when there is no label                             |
| Description | `description`                                                          |
| States      | `modal` when modal; `disabled` while it slides out                     |
| Focus       | Modal: trapped while open, restored on closing. Not modal: moved to it |

The close button is a [button](/components/button) named Close, with a
✕ drawn on it.

## When to use something else

- A question that must be answered before anything else:
  [Dialog](/components/dialog), in the middle of the window.
- A short list of choices attached to a button: [Menu](/components/menu).
- Navigation that is always there on a wide screen:
  [NavigationRail](/components/navigation-rail).

## Next

[Popover](/components/popover) puts content beside the control that
opened it, without taking the page away.
