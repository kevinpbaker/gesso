---
description: 'Spinner: show that work is going on when there is no way to say how much is left, with its props, semantics and reduced-motion behaviour.'
---

# Spinner

`Spinner` shows that work is going on and cannot say how much is left.
Put it beside the sentence that names the work, and give it a `label`
that names the work too. When the work can report how far along it is,
use a [ProgressBar](/components/progress-bar) instead: a reader who
watches a spinner for eight seconds learns only that the app has not
stopped.

<LiveExample id="spinner" height="260" />

<<< @/src/examples/SpinnerExample.tsx#spinner

The three sizes are the usual three places: beside a line of body
text, small and muted beside a line of detail, and large in the middle
of a region that has nothing to show yet.

## The props that matter

| Prop    | Type           | Default           | What it does                                |
| ------- | -------------- | ----------------- | ------------------------------------------- |
| `size`  | `number`       | `20`              | The side of the square, in logical pixels.  |
| `label` | `string`       | `'Loading'`       | What a screen reader hears. Name the work.  |
| `color` | `UiColorValue` | `'controlAccent'` | A palette name or a colour, for the blades. |

`Spinner` also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`, which reach the square that turns.

All three props follow a bound value. A spinner that turns `danger`
when a wait goes on too long, or grows with its region, is the same
spinner, and needs no new `key`. The blades are painted boxes, so a
theme change recolours them with nothing redrawn.

The default label comes from the app's words under `gesso.loading`, so
a translated app hears its own word for it.

## Behaviour

### What a screen reader hears

| What   | Value                                             |
| ------ | ------------------------------------------------- |
| Role   | `status`                                          |
| Name   | `label`, or "Loading" when none was given         |
| States | `busy`, always                                    |
| Value  | None. A spinner cannot say how far along work is. |

A spinner without a label is still announced. That is the opposite of
an [Image](/components/image) without `alt`, which drops out of the
tree. A spinner is never decorative: it exists to say that something is
going on. Still, name the work where you can: "Loading" three times on
one screen is three waits the reader cannot tell apart.

When the work ends, remove the spinner. A spinner that is not busy has
nothing to say.

### Keyboard and focus

A spinner is not a tab stop and binds no keys. Do not move focus to it
when work starts. The control that started the work is where the
reader is, so say the state there, for example with a
[Button](/components/button) that is `busy`.

### Motion

Eight blades of fixed, fading opacity sit in a square, and only the
square's rotation changes: eight steps of 110 ms a turn, on the frame
clock every other animation uses. The animation stops when the spinner
leaves the tree.

The spinner keeps turning when the reader has asked for reduced motion.
A spinner that has stopped says that the work has stopped, which is
false. The same rule keeps a [Video](/components/video) playing. An
app that wants no movement at all shows a line of text instead, or a
progress bar with a value, which both say more.

### At a small width

The square keeps its size in a tight row (`flexShrink: 0`), so the text
beside it shrinks or wraps instead. Give that text `flexShrink={1}`,
as the example does.

## When to use something else

- The work can say how far along it is:
  [ProgressBar](/components/progress-bar).
- The layout of what is loading is known: [Skeleton](/components/skeleton)
  draws its shape, so nothing moves when it arrives.
- A button started the work: the button's own `busy` state says so on
  the control itself.

## Next

[ProgressBar](/components/progress-bar) shows how far along work is,
and has an indeterminate form for when it cannot say.
