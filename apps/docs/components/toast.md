---
description: 'Toast: a transient notice drawn over the app, announced through its role rather than by taking focus.'
---

# Toast

`Toast` is a notice that announces itself and goes away. Use it to
confirm something that has already happened, or to report something
that failed, when the reader does not have to answer.

<LiveExample id="toast" height="240" />

<<< @/src/examples/ToastExample.tsx#toast

Press Mark as packed: a notice comes up in the bottom corner with Undo,
and closes itself after five seconds. Undo puts the order back to Paid.
Press Print label: the error stays until you press its ✕.

## The application opens it

There is no uncontrolled form, because a toast is up only when the
application puts it up. `open` opens it. `onClose` runs when the timer
ends, the ✕ is pressed, or the action is pressed: write `open` back to
`false` there.

Writing `open` true again while a toast is up is not a change, so it
does not restart the timer. To raise the same notice again, close the
toast first, or mount a new one keyed by the notice. A new `message`
in a toast that is up is a new notice, and gets the whole `duration`
from then.

Two toasts open at once are drawn on top of each other in the same
corner, because there is no queue. Raise one at a time, as the example
does.

## The timer waits for the reader

A toast with a `duration` waits while the pointer is on it or focus is
in it. When they leave, it starts again from the whole `duration`, so
it does not close under someone reading it or tabbing to Undo.
`duration={0}` keeps it up until it is dismissed. Use that for
anything the reader must see, because a notice that leaves on its own
can be missed.

## An action

`action` puts one button in the toast, most often to take back what it
reports, as Undo does here. Pressing it calls `onAction` and closes the
toast. The timer closing the toast does not call `onAction`, so a toast
that times out has done nothing.

`secondAction` puts one more after it, for the few notices that need two:
`Undo`, and `Show` for where the thing went. A third belongs in a dialog.

A keyboard reaches the action by Tab, after everything on the screen.
Anything that matters should also work without the toast, such as
Mod+Z for an undo. When the reader has to act, rather than may, use a
[dialog](/components/dialog).

## Where it is drawn

`Toast` leaves an invisible placeholder where it is written and draws
its box in the [overlay layer](/layout/positioning-and-overlays#the-overlay-layer),
24 pixels off the bottom start corner of the window. Nothing in your
layout moves when one opens. It takes its theme from the placeholder,
so a toast raised from a dark panel is dark.

`bottom-start` is the corner a line of text starts from: bottom left in
left-to-right text, bottom right in right-to-left text. `bottom` centres
it, and `bottom-end` uses the other corner. Raise `offset` past a bar
along the bottom of your window: `offset={72}` clears a 52 pixel bar.

With `swipeToDismiss`, a swipe towards the toast's side, or down from
`bottom`, flicks it away, fading. Past half its width, or flicked, it
closes through `onClose`; short of that it springs back.

## Props

| Prop             | Type                                         | Default          | What it does                                                                               |
| ---------------- | -------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------ |
| `open`           | `boolean`                                    | none             | Whether the notice is up. The application owns this.                                       |
| `onClose`        | `() => void`                                 | none             | Called when the timer expires or the ✕ is pressed. Write `open` back here.                 |
| `message`        | `string`                                     | `''`             | The text, and the accessible name of the box.                                              |
| `tone`           | `'info' \| 'error'`                          | `'info'`         | `info` waits its turn; `error` interrupts. See the semantics below.                        |
| `duration`       | `number`                                     | `4000`           | Milliseconds before it dismisses itself, paused while hovered. `0` keeps it up.            |
| `dismissible`    | `boolean`                                    | `true`           | Shows the ✕ that closes it.                                                                |
| `action`         | `string`                                     | `''`             | The text of a button that acts on the notice: `Undo`, `Retry`. None when empty.            |
| `onAction`       | `() => void`                                 | none             | Called when the action is pressed. The toast then closes, through `onClose`.               |
| `secondAction`   | `string`                                     | `''`             | The text of a second button, after `action`. None when empty.                              |
| `onSecondAction` | `() => void`                                 | none             | Called when the second action is pressed. The toast then closes, through `onClose`.        |
| `placement`      | `'bottom-start' \| 'bottom' \| 'bottom-end'` | `'bottom-start'` | Which part of the bottom edge it is pinned to. `start` follows reading direction.          |
| `offset`         | `number`                                     | `24`             | Pixels between the toast and the viewport's edges.                                         |
| `enter`          | `MotionStateInput \| null`                   | fade, rising 8   | How it comes in. `null` shows it at once. Read when it opens.                              |
| `exit`           | `MotionStateInput \| null`                   | the way it came  | How it leaves. `null` removes it at once. Read when it closes.                             |
| `swipeToDismiss` | `boolean`                                    | `false`          | A swipe flicks it away towards the side it is pinned to, fading. Only while `dismissible`. |

Every prop takes a plain value or a cell. `message`, `tone`, `action`
and `dismissible` follow their cells while the toast is up; `placement`
and `offset` are read when it opens. `Toast` takes none of the shared
layout props. The full list is in the [API reference](/reference/api).

## Keyboard

`Toast` binds no keys and never takes focus, so it does not interrupt
what the reader is doing. Escape is not bound and goes on to the page.
Tab reaches the action and the ✕ after the screen's own controls,
because the overlay layer sits above the app root. With
`dismissible={false}` there is no ✕ and no tab stop, which is safe only
with a `duration` that closes it.

## What a screen reader hears

| What    | Value                                                            |
| ------- | ---------------------------------------------------------------- |
| Role    | `status` when `tone` is `info`, `alert` when it is `error`       |
| Name    | `message`, following it as it changes                            |
| States  | None                                                             |
| Focus   | Never taken. A toast is read through its role, not visited       |
| Dismiss | The ✕ is a `button` named `Dismiss`, present while `dismissible` |
| Action  | A `button` named by `action`, present while it is set            |

The two roles are why `tone` exists. An `alert` interrupts whatever a
screen reader was reading; a `status` waits its turn. Choose by whether
the reader needs to know now, not by whether the news is bad. `error`
also draws the border and the text in the `danger` colour, so one prop
carries the tone both ways.

## What an AI agent did

`AgentActivityToast` is a toast that raises itself. It says what an AI
agent just did to the app once the agent has been quiet for `quietMs`
(1200 by default): "Claude Code made 9 changes: update ×8, create." It
also takes `duration` (6000 by default) and `placement`.
[What agents did](/structure/agents-and-mcp#what-agents-did) says where
the record comes from.

## When to use something else

- The reader must answer: [Dialog](/components/dialog), because a toast
  takes no focus and cannot hold a decision.
- The message is about one field: say it beside the field, with
  `invalid` on the control.
- A label shown on hover: [Tooltip](/components/tooltip).

## Next

[Tour](/components/tour) walks a reader through the parts of a screen,
one step at a time.
