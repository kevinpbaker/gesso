---
description: 'Slider: a number chosen from a range by dragging or with the keys, for a value where the range matters more than the digits.'
---

# Slider

`Slider` is a number chosen from a range by dragging or with the keys.
Use it for a value where the range matters more than the digits: a
threshold, a volume, a zoom. When the digits are the point, and someone
will want to type them, use [NumberInput](/components/number-input).

<LiveExample id="slider" height="260" />

<<< @/src/examples/SliderExample.tsx#sliders

Drag the stock warning and the line under it counts the products it
would flag: the app holds the value and reads it as it moves. Free
shipping keeps its own value and draws a thumb. Click either and try
Page Up, Home and End.

## Controlled or uncontrolled

```tsx
<Slider label="Warn when stock falls to" value={warnAt} onChange={next => (warnAt.value = next)} />
<Slider label="Free shipping over" defaultValue={80} />
```

Which form applies is decided once, when the component is built, from
whether `value` was supplied. Supplying both throws.

A controlled slider draws the value it is given, and `onChange` is a
request. An app that writes back `Math.min(15, next)` caps the slider
at 15 however far it is dragged. A slider handed `value` and no
`onChange` starts at that value and moves on its own, until the app
hands it a new one, as every control in the library does.

An uncontrolled slider keeps its own value and still reports through
`onChange`, so a value you only want to observe needs no state.

## Formatted values and a thumb

`format` turns the number into what is drawn beside the label and what
a screen reader says: `5 left`, `$80`. Without it the bare number is
shown, and `40` and `40%` are different announcements.

`thumb` draws a round handle, 12 px across, at the end of the fill. It
is off by default, because the fill already says where the value is.
Turn it on where the value is something a person aims at and drags,
as the free shipping slider does: the handle is a bigger target than
the line.

## Docked to an edge

A media scrubber is a slider with no label above it, sitting on the
edge between a picture and the controls under it:

```tsx
<Slider label="Position" labelHidden trackAlign="start" thumb paintedFill value={position} onChange={seek} />
```

`labelHidden` draws the track alone and removes the label's space as
well as its paint; the label still names the control for a screen
reader. `trackAlign="start"` puts the track at the top of the
control's 20 px strip, so the rest of the strip below it is the part a
pointer may miss by. `paintedFill` repaints the fill instead of laying
it out, for a value that moves many times a second on its own, such as
a playing clip's position.

## Props

| Prop           | Type                        | Default    | What it does                                                                                                  |
| -------------- | --------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------- |
| `value`        | `number`                    | none       | The value to show. Supplying it makes the slider controlled.                                                  |
| `defaultValue` | `number`                    | `0`        | The value to start at, for a slider that owns its own. Supplying both throws, naming the component.           |
| `onChange`     | `(value: number) => void`   | none       | Called with a value already clamped to the range and snapped to the step.                                     |
| `min`          | `number`                    | `0`        | The bottom of the range, and what Home goes to.                                                               |
| `max`          | `number`                    | `100`      | The top of the range, and what End goes to.                                                                   |
| `step`         | `number`                    | `1`        | What an arrow key moves by, and the grid every value is snapped to, counted from `min`.                       |
| `label`        | `string`                    | `''`       | Drawn to the left of the value and used as the accessible name.                                               |
| `disabled`     | `boolean`                   | `false`    | Refuses focus, ignores the keys and the drag, and fills the track in the disabled foreground token.           |
| `format`       | `(value: number) => string` | none       | How the value is drawn beside the label and how it is spoken.                                                 |
| `labelHidden`  | `boolean`                   | `false`    | Draws the track alone. The label still names the control.                                                     |
| `trackAlign`   | `'center' \| 'start'`       | `'center'` | Where the track sits inside the control's 20 px strip.                                                        |
| `thumb`        | `boolean`                   | `false`    | Draws a round handle at the filled end of the track.                                                          |
| `paintedFill`  | `boolean`                   | `false`    | Draws the fill and thumb at the value instead of laying them out, for a value that moves many times a second. |
| `ref`          | `UiNodeRef`                 | none       | Receives the node that _is_ the slider, which is what a form focuses and an overlay anchors to.               |

Snapping clamps to `[min, max]`, rounds to the nearest multiple of
`step` counted from `min`, then rounds to the step's own decimal
places, so a step of `0.1` cannot give `0.30000000000000004`.

The [shared layout props](/components/#layout-is-yours) land on the
slider's root, and `rootModifiers` attaches to the node that takes
focus. There are no colour props: the fill and the track are theme
tokens.

## Behaviour

**Keyboard.** The slider is one tab stop, and the focus ring is drawn
on it.

| Key                | What it does                                           |
| ------------------ | ------------------------------------------------------ |
| Right, Up          | One step up (Right is one step down right to left)     |
| Left, Down         | One step down (Left is one step up right to left)      |
| Page Up, Page Down | A tenth of the range, or one step, whichever is larger |
| Home               | `min`                                                  |
| End                | `max`                                                  |

Every key clamps, so a step past the end is the end. Keys the slider
does not use go on to whatever is listening above, so a slider can sit
in a dialog that closes on Escape. Under `textDirection: 'rtl'` the
track fills from the right and Left and Right swap; Up and Down do not.

**Pointer.** A press focuses the slider and jumps to where it landed,
and the track follows the pointer from the first pixel. The strip you
can grab is 20 px tall while the track drawn in it is 6, so the target
is bigger than the line. A drag on the track does not scroll a
container above it.

**Screen readers.** The slider is the node with the `slider` role,
named by `label`. It reports `valueNow`, `valueMin` and `valueMax` as
numbers and `valueText` as what `format` returned. A disabled slider
stays in the tree, marked `disabled`, because unavailable is worth
announcing. A reader's own command for a slider, such as VoiceOver's
VO+Up, moves it a step without moving focus. In Firefox the arrow keys
do that and the command does not
([why](/access/the-mirror#limits)).

**Small widths.** The track fills the width it is given, and the label
and value share the row above it. The example works at 340 px.

## When to use something else

- To type an exact number, use [NumberInput](/components/number-input).
- To choose a span with a low and a high end, such as a price range,
  use [RangeSlider](/components/range-slider).
- For a handful of named levels, such as Small, Medium and Large, use
  a [SegmentedControl](/components/segmented-control).

## Next

[RangeSlider](/components/range-slider) is the same track with two
thumbs, for a span instead of a single value.
