---
description: 'ProgressBar: show how far along work is, or that it is going on when it cannot say, with its range, props and the value it reports.'
---

# ProgressBar

`ProgressBar` shows how far along work is: orders packed, photos
uploaded, rows imported. Give it a `value` and it fills. Give it no
value and it sweeps, for work that has started but cannot say its size
yet. Both are one component because a screen reader hears one control:
a `progressbar`, with a value or without one.

<LiveExample id="progressbar" height="300" />

<<< @/src/examples/ProgressBarExample.tsx#progress

Press "Pack next order" and the bar fills by one sixth; a screen reader
hears "3 of 6" against the range, not a fraction. The stock import has
no value yet, so its bar sweeps.

## The props that matter

| Prop        | Type     | Default      | What it does                                                    |
| ----------- | -------- | ------------ | --------------------------------------------------------------- |
| `value`     | `number` | none         | The work done so far. With no value, the bar sweeps.            |
| `min`       | `number` | `0`          | The bottom of the range.                                        |
| `max`       | `number` | `1`          | The top of the range.                                           |
| `label`     | `string` | `'Progress'` | What a screen reader hears. Name the work.                      |
| `thickness` | `number` | `6`          | The height of the track, and the radius of its ends. Read once. |

`ProgressBar` also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`, which reach the track. The bar has no width of its
own, so give it a `width` or a `flex`.

There are no colour props. The track is `controlBackground` and the
fill is `controlAccent`, so a theme restyles every bar at once.

## The value and the range

`value`, `min` and `max` follow a bound value. Use the range the work
has: six orders is `max={6}`, a 24 MB upload is `max={24}`. What a
screen reader hears is the value as it stands, with its units intact.

The fill is clamped to the track, because a fill wider than its track
would be a false picture. The reported value is not clamped, because
that would be a false number.

Whether the bar sweeps or fills follows `value` as it comes and goes.
Work often starts before its size is known, so bind the bar to a value
that is `undefined` at first: it sweeps until a number arrives, then
fills. If the value goes back to `undefined`, the bar sweeps again from
the start of the track.

Under a right-to-left reading the fill grows from the right, the way
the line reads.

## Behaviour

### What a screen reader hears

| What   | With a value             | With no value |
| ------ | ------------------------ | ------------- |
| Role   | `progressbar`            | `progressbar` |
| Name   | `label`                  | `label`       |
| Value  | `value`, `min` and `max` | None          |
| States | None                     | `busy`        |

A bar with no value reports no value, not zero. Zero is a different
claim: a reader told "0 per cent" hears that nothing has happened yet.
The value goes to assistive technology as it changes, so a bar moved
from anywhere in the app stays current without a rebuild.

### Keyboard and focus

A progress bar reports and takes no input. It is not a tab stop. A
control where the reader chooses a value in a range is a
[Slider](/components/slider).

### Motion

The sweep is 24 steps of 90 ms on the frame clock, as a fraction of the
track, so it follows the bar when the bar is resized. It stops when the
bar gets a value or leaves the tree.

The sweep goes on under reduced motion, for the reason a
[Spinner](/components/spinner) keeps turning: a still bar says that
nothing is happening.

### At a small width

The bar is as wide as its region and has no text of its own. Put the
label and the count above it, as the example does, so the count never
has to fit inside the fill.

## When to use something else

- No size and no room for a bar, such as beside a line of text:
  [Spinner](/components/spinner).
- An amount inside a known range that is not work being done, such as
  seats booked or stock left: [Meter](/components/meter).
- The reader chooses the value: [Slider](/components/slider).

## Next

[Meter](/components/meter) shows an amount inside a range, such as
seats booked in a class.
