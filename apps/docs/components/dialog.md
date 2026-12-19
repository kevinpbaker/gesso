---
description: 'Ask a question the reader must answer with Dialog: a modal window that traps the keyboard, dims the page, closes on Escape when it may, and hands focus back to its opener.'
---

# Dialog

`Dialog` is a modal window: while it is open the keyboard stays inside
it, and closing it hands the keyboard back to whatever opened it. Use it
when the next thing the reader does must be to answer it, such as
confirming a refund that cannot be undone.

<LiveExample id="dialog" height="300" />

<<< @/src/examples/DialogExample.tsx#dialog

Press Refund and then Tab a few times: focus stays on the two buttons
inside. Escape, or a press on the dimmed page, closes it, and focus goes
back to Refund. Print labels opens a dialog with `dismissible={false}`:
Escape and a press outside do nothing, and only Stop printing closes it.

## The application owns `open`

There is no `defaultOpen`, because the reason a dialog is open always
belongs to the application. The dialog follows `open`: writing `true`
opens it and writing `false` closes it, from anywhere.

`onClose` runs once per close, whatever closed it: Escape, a press on
the backdrop, a write of `false`, or the component unmounting. Write
`open` back to `false` in it, as the example does, so the cell and the
dialog stay in step. If you do not, the next write of `true` does
nothing, because the cell already says `true`.

## Body and footer

`title` is drawn at the top and is the dialog's accessible name.
`description` is drawn under it. Both are bound, so they follow a cell.

`content` is the body, and `footer` is kept at the bottom, for the
buttons that act or close. On a short screen the title stays at the top
and the body scrolls between the title and the footer, so the buttons
in `footer` are always in reach. Both are read once, when the dialog
opens, so a body that changes while it is open is one element with a
bound value inside it.

The body is as wide as the dialog inside its padding, so a field given
`width={percent(100)}` spans it. A list that should shrink on a short
screen takes `minHeight={0}`, as a flex item does in CSS.

## `dismissible`

Every dialog has a backdrop over the whole page, so nothing beneath it
takes a press or a wheel while it is up. `dismissible`, on by default,
decides two things: whether Escape closes the dialog, and whether a
press on the backdrop does. Set it to `false` for a dialog the reader
must not back out of, such as one that tracks work in progress.

The keyboard trap is the same either way: both dialogs in the example
are modal.

## The dimmed page

The backdrop is filled with the theme's `scrim` colour, so the page
shows through, dimmed, and the dialog lifts off it. It fades in with
the dialog, and is there at once under reduced motion. `scrim={false}`
leaves the page undimmed but still keeps it from presses. Only a modal
overlay dims the page; a menu or a popover never does.

## Props

| Prop          | Type         | Default   | What it does                                                                                                           |
| ------------- | ------------ | --------- | ---------------------------------------------------------------------------------------------------------------------- |
| `open`        | `boolean`    | none      | Whether the dialog is on screen. The application owns it; a dialog never opens itself.                                 |
| `onClose`     | `() => void` | none      | Called when the dialog closes, whatever closed it.                                                                     |
| `title`       | `string`     | `''`      | Drawn at the top, and used as the accessible name. An empty title draws no heading.                                    |
| `description` | `string`     | `''`      | Drawn under the title, and carried on the record as the description.                                                   |
| `content`     | `UiChild`    | empty row | The body: buttons, fields, whatever the dialog is for.                                                                 |
| `footer`      | `UiChild`    | none      | Kept at the bottom, under the body, however the body scrolls: the buttons that act or close. Read once, when it opens. |
| `dismissible` | `boolean`    | `true`    | Whether Escape and a press outside close it. See below; it is more than one thing.                                     |
| `scrim`       | `boolean`    | `true`    | Whether the page behind it is dimmed with the theme's `scrim`. Read once, when it opens.                               |
| `width`       | `number`     | `360`     | Its width in logical pixels, or less on a narrow screen. Read once, when it opens.                                     |

`Dialog` takes none of the shared layout props, because nothing is
drawn where it is written. It leaves a placeholder there and draws into
the overlay layer above the application, carrying the placeholder's
theme and text style with it, so a dialog opened inside a dark panel is
dark. [Positioning and overlays](/layout/positioning-and-overlays#the-overlay-layer)
explains the layer. The full list is in the [API reference](/reference/api).

## Keyboard

| Key         | What it does                                                             |
| ----------- | ------------------------------------------------------------------------ |
| `Escape`    | Closes the dialog, when `dismissible` is on. Bound on the dialog itself. |
| `Tab`       | The next focusable inside the dialog, wrapping at the end                |
| `Shift+Tab` | The previous one, wrapping at the start                                  |

Tab is the focus manager walking the trapped scope, so nothing has to
list the buttons inside. Escape closes only the topmost dialog, because
focus is inside the innermost trap and the key never reaches a dialog
underneath. [Focus and traps](/interaction/focus-and-traps) explains
the trap.

## What a screen reader hears

| What        | Value                                                           |
| ----------- | --------------------------------------------------------------- |
| Role        | `dialog`, on the box holding the content                        |
| Name        | `title`                                                         |
| Description | `description`                                                   |
| States      | `modal`, always, for as long as the dialog is open              |
| Focus       | Trapped in the dialog while it is open, and restored on closing |

`modal` is always set, because there is no non-modal form. Each dialog
releases its own trap by name, so a dialog closed on a timer while a
menu is open over it leaves the menu holding the keyboard.

## At a small width

The dialog is centred, with a 16 pixel margin on each side, and is never
larger than the window: a 520 pixel dialog on a 375 pixel phone is 343
wide, and a form taller than the window scrolls its body. The entrance
fades and scales from 0.96 to 1, which costs a repaint and no layout.

## Asking for an AI agent

`agentConfirmDialog()` is a ready-made `Dialog` that asks the person
whether an AI agent may run a command its contract marks `@confirm`:

```ts
import { agentConfirmDialog } from 'gesso-components';

renderRoot(App).useAgentConfirm(agentConfirmDialog());
```

[Asking the person](/structure/agents-and-mcp#asking-the-person) has
the rest.

## When to use something else

- Content beside what opened it, that needs no answer:
  [Popover](/components/popover) or [Menu](/components/menu).
- A panel of detail or settings from an edge: [Drawer](/components/drawer).
- A report of what happened: [Toast](/components/toast).

## Next

[Drawer](/components/drawer) is the same modal behaviour in a panel
that slides in from an edge.
