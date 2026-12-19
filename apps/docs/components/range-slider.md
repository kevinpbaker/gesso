---
description: 'RangeSlider: a low and a high value chosen from one range with two thumbs, such as a price filter.'
---

# RangeSlider

`RangeSlider` is a low and a high value chosen from one range, each
with a thumb of its own: a price between two amounts, a time of day
between two hours. It is [Slider](/components/slider) twice over one
track, and what that page says about snapping, direction and the drag
holds for each thumb.

<LiveExample id="rangeslider" height="300" />

<<< @/src/examples/RangeSliderExample.tsx#range

Price is controlled: the app counts the products inside the span, and
the thumbs keep $10 apart. Class time keeps its own pair, and its
thumbs are named outright. Tab onto a thumb and press End, then Tab to
the other and press Home.

## Controlled or uncontrolled

```tsx
<RangeSlider label="Price" value={price} onChange={next => (price.value = next)} />
<RangeSlider label="Price" defaultValue={[20, 60]} />
```

Which form applies is decided once, when the component is built, from
whether `value` was supplied. Supplying both throws.

A controlled range slider draws the pair it is given, and `onChange` is
a request. An app that writes back `[low, Math.min(80, high)]` caps the
top thumb at 80 however far it is dragged. One handed `value` and no
`onChange` starts at that pair and moves on its own from there.

Every pair the control reports is in order and keeps `minDistance`, so
`onChange` never has to sort or check it. A pair your app writes is
drawn sorted and clamped to the range, so the span cannot be drawn
inside out.

For a list that filters on the span, use `onChangeEnd`: it fires once
the person lets go, not for every value a drag passes.

## Naming the thumbs

A thumb's name comes from `label`: "Price" names them "Minimum price"
and "Maximum price". The label's first letter is lower-cased so the
words read as one phrase, unless it starts with an abbreviation: "CPU
load" gives "Minimum CPU load". With no label the thumbs are still
told apart, as "Minimum" and "Maximum".

When those are the wrong words, `thumbLabels` names them outright, as
the class times do with "Starts after" and "Starts before".

## A look of its own

`look` draws the same control as another design system's slider. Every
part not given keeps Gesso's look, and the keys, the drag and the names
do not change.

```tsx
<RangeSlider
  label="Price"
  labelHidden
  look={{
    height: 40,
    thumbSize: 28,
    thumbColor: 'surface',
    thumbBorderColor: 'border',
    trackHeight: 3,
    trackRadius: 2
  }}
/>
```

| Part               | Default                                      | What it is                                                              |
| ------------------ | -------------------------------------------- | ----------------------------------------------------------------------- |
| `height`           | `20`                                         | The strip that takes presses and drags; track and thumbs are centred.   |
| `thumbSize`        | `16`                                         | The thumbs' diameter. Each hangs half of it past the track's ends.      |
| `thumbColor`       | the span's colour                            | The thumbs' fill.                                                       |
| `thumbBorderColor` | `controlBackground`                          | The ring that tells two thumbs together apart.                          |
| `thumbBorderWidth` | `2`                                          |                                                                         |
| `thumbModifiers`   | none                                         | Besides the focus ring: a ring under the pointer, say. Read when built. |
| `thumbOpacity`     | `1`                                          |                                                                         |
| `trackHeight`      | `6`                                          | The track's thickness, its edge included.                               |
| `trackColor`       | `controlBackground`                          |                                                                         |
| `trackBorderColor` | `controlBorder`                              | A 1 px edge; `null` for none.                                           |
| `trackRadius`      | `3`                                          |                                                                         |
| `trackOpacity`     | `1`                                          | The track's, the span between the thumbs included.                      |
| `fillColor`        | `controlAccent`, `controlForegroundDisabled` | The span between the thumbs.                                            |

## Props

| Prop           | Type                                         | Default      | What it does                                                                                                                                |
| -------------- | -------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `value`        | `readonly [number, number]`                  | none         | The pair to show, low then high. Supplying it makes the slider controlled. A pair out of order or out of range is drawn sorted and clamped. |
| `defaultValue` | `readonly [number, number]`                  | `[min, max]` | The pair to start at, for a slider that owns its own. Supplying both throws, naming the component.                                          |
| `onChange`     | `(value: readonly [number, number]) => void` | none         | Called with the new pair, clamped, snapped and in order, whenever either end moves. A key or a press that moves nothing calls nothing.      |
| `onChangeEnd`  | `(value: readonly [number, number]) => void` | none         | Called with the pair once a person lets go: at the release of a press or drag that moved an end, and after each key that moved one.         |
| `min`          | `number`                                     | `0`          | The bottom of the range.                                                                                                                    |
| `max`          | `number`                                     | `100`        | The top of the range.                                                                                                                       |
| `step`         | `number`                                     | `1`          | What an arrow key moves a thumb by, and the grid both thumbs are snapped to, counted from `min`.                                            |
| `minDistance`  | `number`                                     | `0`          | The least gap the thumbs keep between them. At `0` they can meet.                                                                           |
| `label`        | `string`                                     | `''`         | Drawn beside the two values, used as the group's name, and the stem of the thumbs' names.                                                   |
| `thumbLabels`  | `readonly [string, string]`                  | derived      | The thumbs' names outright.                                                                                                                 |
| `disabled`     | `boolean`                                    | `false`      | Takes both thumbs out of the tab order, ignores the keys and the drag, and draws the span and thumbs in the disabled foreground token.      |
| `format`       | `(value: number) => string`                  | none         | How each value is drawn beside the label and how it is spoken: `"$40"`.                                                                     |
| `labelHidden`  | `boolean`                                    | `false`      | Draws the track alone. The label still names the group and the thumbs, and its space is removed, not left blank.                            |
| `ref`          | `UiNodeRef`                                  | none         | Receives the minimum thumb's node, the first tab stop, which is what a form focuses.                                                        |
| `look`         | `RangeSliderLook`                            | Gesso's      | How the track and thumbs are drawn. See [A look of its own](#a-look-of-its-own).                                                            |

The [shared layout props](/components/#layout-is-yours) and
`rootModifiers` land on the slider's root, which is the group. The
focus ring is drawn on each thumb, because that is where the keyboard
is.

## Behaviour

**Keyboard.** Each thumb is its own tab stop with its own focus ring.
The keys move only the focused thumb.

| Key                | What it does                                                                  |
| ------------------ | ----------------------------------------------------------------------------- |
| Right, Up          | One step up (Right is one step down right to left)                            |
| Left, Down         | One step down (Left is one step up right to left)                             |
| Page Up, Page Down | A tenth of the range, or one step, whichever is larger                        |
| Home               | As low as this thumb may go: `min`, or `minDistance` above the minimum thumb  |
| End                | As high as this thumb may go: `max`, or `minDistance` below the maximum thumb |

The thumbs never cross and never come closer than `minDistance`, and a
key pressed against that limit reports nothing. Under
`textDirection: 'rtl'` the minimum thumb sits on the right, and Left
and Right swap on both thumbs, as on a Slider.

**Pointer.** A press on the track moves the nearer thumb to where it
landed, focuses that thumb, and drags it from the first pixel. A thumb
dragged into the other stops against it, `minDistance` short; the drag
does not pass to the other thumb. When the two thumbs sit on one value,
a press on them moves neither, and the drag that follows decides:
toward the bottom of the range takes the minimum thumb, toward the top
the maximum. That frees two thumbs stuck together at one end.

**Screen readers.** The root is a `group` named by `label`, holding two
`slider`s. Each thumb reports `valueNow` and `valueText` as Slider does,
and `valueMin` and `valueMax` as how far **this thumb** can go, not the
whole range. In the example, the minimum price thumb's maximum is $50:
the other thumb's $60 less the $10 gap. A disabled range slider marks
both thumbs and the group `disabled`.

**Small widths.** The track fills the width it is given, with the label
and both values on the row above it. The example works at 340 px.

## When to use something else

- For one value, use [Slider](/components/slider).
- When the two ends are exact numbers someone types, such as a
  wholesale order's minimum and maximum quantity, use two
  [NumberInputs](/components/number-input).

## Next

[NumberInput](/components/number-input) is a value typed rather than
dragged, for when the digits are the point.
