---
description: 'Skeleton and SkeletonText: grey stand-ins with the same box as the content they wait for, with their props, the shimmer, reduced motion and what a screen reader hears.'
---

# Skeleton

`Skeleton` is a grey block with the same box as the content it waits
for. `SkeletonText` is a run of bars, the stand-in for a few lines of
text. Use them when a screen knows the shape of what is coming before
the content arrives: a list of rows, a card, a profile header.

The point is that nothing moves when the content arrives. A stand-in
with the wrong box is worse than none: the reader gets the jump anyway,
plus a flash of grey. So the first thing to give a skeleton is its
size.

<LiveExample id="skeleton" height="480" />

<<< @/src/examples/SkeletonExample.tsx#skeleton

The team arrives after a short wait. Press "Reload" to see the wait
again, and watch "Invite a teammate": it stays where it is, because
each stand-in row has the real row's box.

## Declare the box once

The example declares `ROW_HEIGHT` once and uses it for the row and for
its stand-in. Do the same. A number typed into the stand-in that
happens to match the row today will not match it after the next
change to the row.

A `Skeleton` with no size fills the width it is given and is 16 pixels
tall, a line of body text. A `circle` with no size is 40 pixels, the
size of a medium [Avatar](/components/avatar). Give a circle one
measurement and it takes the other from it.

## The props that matter

### `Skeleton`

| Prop       | Type       | Default        | What it does                                     |
| ---------- | ---------- | -------------- | ------------------------------------------------ |
| `width`    | `UiLength` | `percent(100)` | The box. Give it the width of the real content.  |
| `height`   | `UiLength` | `16`           | The box. Give it the height of the real content. |
| `circle`   | `boolean`  | `false`        | A disc, for an avatar's place. Read once.        |
| `radius`   | `number`   | `4`            | Corner rounding. Ignored by a circle. Read once. |
| `shimmer`  | `boolean`  | `false`        | Breathe instead of standing still. Read once.    |
| `label`    | `string`   | `'Loading'`    | What a screen reader hears.                      |
| `announce` | `boolean`  | `true`         | Whether it says anything at all.                 |

### `SkeletonText`

| Prop         | Type                  | Default        | What it does                                            |
| ------------ | --------------------- | -------------- | ------------------------------------------------------- |
| `lines`      | `number`              | `3`            | How many bars. Read once.                               |
| `widths`     | `readonly UiLength[]` | full, then 60% | Each bar's width in order; the last repeats. Read once. |
| `lineHeight` | `number`              | `12`           | How thick each bar is. Read once.                       |
| `gap`        | `number`              | `8`            | The space between bars.                                 |
| `shimmer`    | `boolean`             | `false`        | Breathe instead of standing still. Read once.           |
| `label`      | `string`              | `'Loading'`    | What a screen reader hears.                             |
| `announce`   | `boolean`             | `true`         | Whether the run says anything at all.                   |

Both take the [shared layout props](/components/#layout-is-yours) and
`rootModifiers`. The props marked "read once" decide the shape of the
element tree, so to change one give the skeleton a new `key`. `label`,
`announce`, `gap` and the layout props follow a bound value.

There are no colour props. Both paint in `placeholder`, the palette's
token for content that has not arrived. To change it, put a theme
around them; see
[Themes and the environment](/appearance/themes-and-the-environment).

## Behaviour

### What a screen reader hears

| What   | With `announce` (the default) | With `announce={false}` |
| ------ | ----------------------------- | ----------------------- |
| Role   | `status`                      | None                    |
| Name   | `label`, or "Loading"         | None                    |
| States | `busy`                        | None                    |

A `status` is read when it appears. One stand-in should say "Loading"
once, and so should a list of twelve: twelve announcements carry no
more than one. So the container speaks and the stand-ins inside it are
silent. `SkeletonText` does this for its own bars: the column is the
`status` and the bars say nothing. For a group you build, do what the
example does: set `announce={false}` on every stand-in, and give the
column around them the `status` role, a label and `busy` while it
waits.

`announce` is `true` by default so that a single skeleton, the common
case, is not silent by oversight.

### Pointer and keyboard

A skeleton is not a tab stop, is not selectable and is not
hit-testable, so a press goes through to whatever it sits in, such as a
pressable card.

### The shimmer

The shimmer is off by default. A skeleton already says that content is
coming, and a page of moving grey is harder to read past than a page of
still grey. Turn it on for a wait long enough that still grey starts to
look like a broken layout.

It breathes from 55% to full opacity and back every 1.6 seconds, in
steps of 100 ms, on the frame clock. A `SkeletonText` costs one
animation however many bars it has, because the opacity is on the
column. The animation stops when the skeleton leaves the tree.

### Reduced motion

Under reduced motion the shimmer stops, at full opacity, so it looks
the same as a skeleton with `shimmer` off. That is the opposite of
[Spinner](/components/spinner), on purpose. A spinner's movement is its
message, and a still one says the work stopped. A shimmer says nothing
that still grey does not. See [Motion](/appearance/motion).

### At a small width

A stand-in follows the same layout as the row it holds a place for, so
it narrows the same way. Give text stand-ins percentage `widths`, as
the example does, so the bars shorten with the row.

## When to use something else

- The shape of what is coming is not known:
  [Spinner](/components/spinner).
- The work can say how far along it is:
  [ProgressBar](/components/progress-bar).

## Next

[A settings page](/recipes/settings-page) puts the components together
in one screen.
