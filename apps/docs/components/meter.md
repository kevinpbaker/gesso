---
description: 'Meter: a measurement inside a known range, with good, middling and poor bands, its props and what a screen reader hears.'
---

# Meter

`Meter` shows where a measurement sits inside a known range, right now:
mugs left on the shelf, how much of a budget is spent, seats booked in
a class. It is a read-out, not a task. A reading can go down again
without anything going wrong, and it never reaches an end and stops.
Give it `low`, `high` and `optimum`, and it colours itself good,
middling or poor.

<LiveExample id="meter" height="300" />

<<< @/src/examples/MeterExample.tsx#meter

Press "Wholesale order of 12" twice and the mug stock walks from the
good band, through the middle one and into the poor one. Press "Book a
courier pickup" and the budget walks the same three bands the other
way, because less spent is better. The example writes no colour logic.

## Meter or ProgressBar

A [ProgressBar](/components/progress-bar) reports how far along a task
is: it starts empty, fills and ends, and every pixel of it says that
something is under way. A meter says only where a quantity sits. A
shelf that holds 33 mugs of 60 is not 55% of the way through anything.

So a task with a size is a ProgressBar, and a quantity with a range is
a Meter. If the reader sets the number rather than reads it, use a
[Slider](/components/slider).

## The props that matter

| Prop        | Type                        | Default    | What it does                                                        |
| ----------- | --------------------------- | ---------- | ------------------------------------------------------------------- |
| `value`     | `number`                    | required   | The reading. There is no meter without one.                         |
| `min`       | `number`                    | `0`        | The bottom of the range.                                            |
| `max`       | `number`                    | `1`        | The top of the range.                                               |
| `label`     | `string`                    | none       | The meter's name. Always give one.                                  |
| `low`       | `number`                    | `min`      | The edge of the bottom band, in the units of `value`.               |
| `high`      | `number`                    | `max`      | The edge of the top band.                                           |
| `optimum`   | `'low' \| 'high'`           | `'high'`   | Which end of the range is the good end.                             |
| `showValue` | `boolean`                   | `false`    | Draw the reading beside the bar. Read once.                         |
| `format`    | `(value: number) => string` | percentage | How the reading is written, for the screen and for a screen reader. |

`Meter` also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`. It has no width of its own, so give it a `width`
or a `flex`.

Every prop but `showValue` follows a bound value. `showValue` decides
the meter's shape, so to add or remove the reading give the meter a new
`key`.

`format` is a function, and functions are compared by identity. One
written inside the component is a new function on every build, so
declare it at module scope, as the example does.

There are no colour props. To change the colours, put a theme around
the meter; see [Themes and the environment](/appearance/themes-and-the-environment).

## The bands

| `optimum` | Good (`controlAccent`) | Middling (`textMuted`) | Poor (`danger`)    |
| --------- | ---------------------- | ---------------------- | ------------------ |
| `'high'`  | at or above `high`     | between the two        | at or below `low`  |
| `'low'`   | at or below `low`      | between the two        | at or above `high` |

`'high'` suits stock, seats or battery charge. `'low'` suits a budget
spent or a disk filled.

An edge you do not give sits at the end of the range. Give neither
edge and the bands are off: the bar is `controlAccent`, because you
have said nothing about what a good reading is. Poor is tested before
good, so edges given the wrong way round still give one answer.

The middle band is `textMuted` because the palette has no warning
colour. Muted ink is legible on the track in both stock palettes and
claims nothing, which is what a middling reading says.

## Clamping and odd ranges

A `value` outside the range clamps the fill, because a fill wider than
its track would be a false picture. It does not clamp the reported
value or the band, because that would be a false number: 140% of a
quota is poorer than 100%, not the same.

`max <= min` draws an empty bar and reports the range as given. Ranges
often come from data, such as a class with no seats set yet, so a
meter shows the odd range instead of throwing.

## Behaviour

### What a screen reader hears

| What   | Value                                                    |
| ------ | -------------------------------------------------------- |
| Role   | `progressbar`                                            |
| Name   | `label`, or the drawn reading when there is no label     |
| Value  | `valueNow` is the raw `value`; `valueMin` and `valueMax` |
| Text   | `valueText`: what `format` returns                       |
| States | None                                                     |

The role is `progressbar` because Gesso's roles have no `meter`, and
`progressbar` is the one range role that is not a control. Some screen
readers say "progress" for it. A good `label` and `format` say what the
reading is, so the reader does not have to guess.

`format`'s answer goes in `valueText`, which a screen reader reads in
place of the number: "33 left", not "33". It is there whether or not
`showValue` draws it. The drawn reading has no record of its own,
because a `progressbar`'s children are presentational.

The band is paint only. To have "running low" heard, say it in
`format`.

Without a `label`, the name falls back to the drawn reading, or to
nothing when `showValue` is off. "33 left" is not a name, so pass a
label.

### Keyboard and focus

A meter takes no input and is not a tab stop.

### At a small width

The bar shrinks and the drawn reading does not: it keeps its width and
does not wrap. At 340 px keep the reading short, as "33 left" is, or
put a longer one in the text above the bar and leave `showValue` off.

## When to use something else

- Work with a size: [ProgressBar](/components/progress-bar).
- The reader picks the value: [Slider](/components/slider).
- A count with no range: [Badge](/components/badge).

## Next

[Skeleton](/components/skeleton) holds the shape of content that has
not loaded yet.
