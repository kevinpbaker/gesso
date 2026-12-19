---
description: 'Popover: a non-modal panel anchored to its trigger, with its props, light dismiss, where focus goes, and what the trigger and the panel announce.'
---

# Popover

`Popover` is a panel beside the control that opened it, and the rest of
the page stays usable around it. Use it for a filter panel, a short form
beside what it edits, or a note too long or too interactive for a
[tooltip](/components/tooltip).

<LiveExample id="popover" height="300" />

<<< @/src/examples/PopoverExample.tsx#popover

Press Filters: the panel opens under it with the caret in the field.
Type "mug", press Apply, and the list shows the mugs. Press About stock
while the filters are open: the filters close and the note opens, in one
press, because a popover puts nothing over the page.

## The anchor is the trigger

`anchor` is the node of the control the popover opens beside. Hand it
over through a `ref` written into a cell, as for
[Menu](/components/menu): a component body runs before the ref fires,
so a plain variable would still hold `null`.

The popover listens to its anchor's clicks itself. A click is what the
pointer, Enter and Space on a focused button, and a screen reader's
press all send, so one listener answers all of them. That is why the
triggers in the example have no `onClick`: one that also wrote `open`
would toggle the popover twice in one press.

The trigger says its own half of the semantics, because a popover cannot
write onto a node it did not draw. [Button](/components/button#a-button-that-opens-something)
takes `expanded`, which it announces as expanded or collapsed, and
`controls`, the panel's node as `panelRef` writes it.

## Controlled or not

Given `open`, the application owns the state. Every close (Escape, a
press outside, Tab out, focus moved away, the anchor pressed again) is
a request through `onOpenChange(false)`. An application that does not
write the value back keeps the popover open, which is how a form with
unsaved changes refuses to go. A press on the anchor of a closed popover
is `onOpenChange(true)`, also a request.

Given `defaultOpen`, or neither, the popover keeps its own state, as
About stock does, and still calls `onOpenChange` on every change.

## Placement

The panel takes the side asked for, flips to the other side when it
would overflow the window and the other side has more room, and shifts
along the anchor to stay on screen. A panel taller than the room is cut
to it, and its content scrolls. It follows its anchor when the page
scrolls, and the wheel does not close it, because a half-filled form
should not vanish when the page moves.

Without `width` the panel is as wide as its content, up to 360 pixels,
and then wraps. `width="anchor"` keeps it as wide as its anchor, as a
field's dropdown is.

`start` and `end` are logical. In right-to-left text the start side is
the anchor's right, and the panel lays out its content right to left.

## Light dismiss

There is no backdrop. A press outside the panel closes it and still
reaches what was pressed, and focus goes where that press puts it.
Nothing dims the page.

Two things outside the panel count as inside: the anchor, because its
press toggles, and every overlay opened after the popover, such as a
[select](/components/select)'s list or a nested popover. Choosing an
option in a select inside a popover leaves the popover open.

## Props

| Prop           | Type                             | Default     | What it does                                                                                                                                                                                                                |
| -------------- | -------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `open`         | `boolean`                        | none        | Whether it is open, when the application owns that. Supplying it makes the popover controlled.                                                                                                                              |
| `defaultOpen`  | `boolean`                        | none        | Whether it starts open, for a popover that owns its own state. Supplying both throws.                                                                                                                                       |
| `onOpenChange` | `(open: boolean) => void`        | none        | Called with what the popover asks to become: `true` on an anchor press, `false` on every close.                                                                                                                             |
| `anchor`       | `UiNode \| null`                 | `null`      | The trigger it opens beside, and whose presses toggle it. Pass a cell, as for `Menu`.                                                                                                                                       |
| `content`      | `UiChild`                        | empty row   | What the panel holds. Read when it opens.                                                                                                                                                                                   |
| `label`        | `string`                         | `'Popover'` | The panel's accessible name. Not drawn.                                                                                                                                                                                     |
| `description`  | `string`                         | `''`        | Read after the name. Not drawn.                                                                                                                                                                                             |
| `side`         | `PopoverSide`                    | `'bottom'`  | `bottom`, `top`, `start` or `end`. Read when it opens.                                                                                                                                                                      |
| `align`        | `PopoverAlign`                   | `'start'`   | `start`, `center` or `end`: which edge of the anchor it lines up with. Read when it opens.                                                                                                                                  |
| `offset`       | `number`                         | `6`         | The gap between the anchor and the panel, in pixels.                                                                                                                                                                        |
| `initialFocus` | `UiNode \| null`                 | none        | The node inside the content to focus as it opens, as a cell its `ref` writes.                                                                                                                                               |
| `width`        | `number \| 'anchor'`             | none        | Its width. Without one it is as wide as its content, up to 360 pixels, and wraps past that. `'anchor'` makes it as wide as its anchor, and keeps it so as the anchor changes width: a field's dropdown. Read when it opens. |
| `framed`       | `boolean`                        | `true`      | Whether it draws its own frame: padding, fill, edge and corners. `false` draws the content alone, for content that brings its own frame, such as a copy of another app's popper. Read when it opens.                        |
| `disabled`     | `boolean`                        | `false`     | Nothing opens it, and an open one closes. Disable the trigger as well, so it says so.                                                                                                                                       |
| `panelRef`     | `(node: UiNode \| null) => void` | none        | Receives the panel's node while it is open, and `null` when it closes: the trigger's `controls`.                                                                                                                            |

`Popover` takes none of the shared layout props, because it draws its
panel in the [overlay layer](/layout/positioning-and-overlays#the-overlay-layer)
and leaves only an invisible placeholder where it is written. The full
list is in the [API reference](/reference/api).

## Keyboard

| Key         | What it does                                                                                       |
| ----------- | -------------------------------------------------------------------------------------------------- |
| `Escape`    | Asks to close, and once closed puts focus back on the anchor                                       |
| `Tab`       | The next control in the panel; after the last, leaves to what follows the anchor and asks to close |
| `Shift+Tab` | The previous control in the panel; before the first, back to the anchor, and asks to close         |

Opening moves focus to `initialFocus`, or to the panel itself when there
is none. The panel then holds focus without becoming a tab stop.

Leaving with Tab closes the popover. The panel is drawn in the overlay
layer, not beside its anchor in the page's order, so a popover left open
behind focus could be reached again only through its anchor, whose press
would close it. A field that uses Tab itself and cancels the key keeps
it. A [TextArea](/components/text-input) does not, so Tab goes on to the
panel's next control.

Focus that leaves any other way (moved by code, by a shortcut, or by a
screen reader) also asks to close. Focus on the anchor, or in an overlay
opened from the panel, does not count as leaving. Focus that goes
nowhere, as when the window loses focus, does not close it.

Inside a modal [dialog](/components/dialog) the popover takes a focus
scope of its own, as a menu does there, and Escape closes the popover
and not the dialog. [Focus and traps](/interaction/focus-and-traps)
explains scopes.

## What a screen reader hears

| What    | Value                                                                                                            |
| ------- | ---------------------------------------------------------------------------------------------------------------- |
| Panel   | `dialog`, named by `label`, with `description` when given, and no `modal` state                                  |
| Trigger | Whatever the caller gives it: a `Button`'s `expanded` and `controls`, set from the popover's state and its panel |
| Content | Its own records, under the panel's                                                                               |

## When to use something else

- A question that must be answered first: [Dialog](/components/dialog).
- A list of commands: [Menu](/components/menu).
- A short label that needs no press: [Tooltip](/components/tooltip).

## Next

[Tooltip](/components/tooltip) is the smallest overlay: a label that
shows on hover and focus, with nothing inside to press.
