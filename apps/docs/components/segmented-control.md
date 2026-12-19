---
description: 'SegmentedControl: one choice from a few as a single track cut into segments, with why it is a radio group rather than a tab list, its props, keyboard map and semantics.'
---

# SegmentedControl

A `SegmentedControl` is one choice from a few, drawn as one track cut into segments: Week / Month / Year, Orders / Sales, Grid / List. Use it when there are two to five exclusive choices, each fits in a word, and the control should cost one line of a toolbar.

<LiveExample id="segmentedcontrol" height="220" />

<<< @/src/examples/SegmentedControlExample.tsx#segmented-control

Click a segment, or Tab to a track and use the arrows. Both tracks are controlled, and the figure reads the same cells, so the controls and the number cannot disagree. "All" is disabled: it is drawn, it refuses a click, and the arrows step over it. The second track is `size="small"`.

## A radio group, not a tab list

A segmented control looks like a browser's tab strip, but it declares a `radiogroup`. A `tablist` promises that each choice reveals a panel, and a screen reader offers to move to that panel. Choosing "Sales" reveals no panel, so a tab list would send the reader somewhere that does not exist. The rule is about what the choice changes:

| What the choice changes           | The component                         |
| --------------------------------- | ------------------------------------- |
| A value the application holds     | `SegmentedControl`                    |
| Which panel of content is shown   | [Tabs](/components/tabs)              |
| A value, with room for a sentence | [RadioGroup](/components/radio-group) |

## Props

| Prop           | Type                         | Default    | What it does                                                                                |
| -------------- | ---------------------------- | ---------- | ------------------------------------------------------------------------------------------- |
| `options`      | `readonly SegmentedOption[]` | required   | The segments, in order. Each is `{ value, label, disabled? }`                               |
| `value`        | `string`                     | none       | The chosen value, when the application owns it. Supplying this makes the control controlled |
| `defaultValue` | `string`                     | none       | The starting choice, when the control owns it                                               |
| `onChange`     | `(value: string) => void`    | none       | Called with the value the control would take, on a click and on a bound key                 |
| `label`        | `string`                     | `''`       | The group's accessible name. It is not drawn: the heading beside it is yours                |
| `disabled`     | `boolean`                    | `false`    | Refuses clicks and keys for the whole track, and marks the subtree unavailable              |
| `size`         | `ButtonSize`                 | `'medium'` | `small`, `medium` or `large`, resolved through the same tokens a `Button` uses              |
| `ref`          | `UiNodeRef`                  | none       | Receives the track, the node that takes focus                                               |

Every prop takes a plain value or an Observable of one, including `options`: the segments are rebuilt when the cell emits. `size` is read once; to change it, change the control's `key`. A segmented control and a [Button](/components/button) of the same `size` are the same height, so they can share a toolbar row.

Supplying both `value` and `defaultValue` throws. Supplying neither, or a value that is in no option, leaves nothing chosen rather than lighting the first segment: the control does not show a choice the application did not make. An arrow then lands on the first or last segment that can be chosen. An empty `options` draws an empty, named track, so nothing beside it moves while the options load.

```tsx
// Controlled: the application owns the choice, and the track shows it.
<SegmentedControl label="Range" options={RANGES} value={range} onChange={next => (range.value = next)} />

// Uncontrolled: the track owns the choice, and reports it if asked.
<SegmentedControl label="Range" options={RANGES} defaultValue="week" onChange={next => save(next)} />
```

## Behaviour

The track is one tab stop, and the segments are not stops of their own. Inside it the arrows move the choice: selection follows focus, as it does on a [RadioGroup](/components/radio-group).

| Key                       | What it does                                          |
| ------------------------- | ----------------------------------------------------- |
| `ArrowRight`, `ArrowDown` | Chooses the next segment, wrapping past the last      |
| `ArrowLeft`, `ArrowUp`    | Chooses the previous segment, wrapping past the first |
| `Home`                    | Chooses the first segment that can be chosen          |
| `End`                     | Chooses the last segment that can be chosen           |

- **Keys:** every key steps over a disabled segment, and a disabled control answers no key. Up and Down are bound too, so the keys match a radio group's in the same form.
- **Focus:** the focus ring is drawn on the track. While it has focus, the chosen segment's ring turns `controlAccent`, so you can see where the arrows will land.
- **Without colour:** the chosen segment has a one pixel ring the others do not, a cue that survives greyscale and a colour vision difference. The ring takes no space, so nothing moves when the choice does.
- **Screen reader:** the track is a `radiogroup` named by `label`; each segment is a `radio` named by its label, and the chosen one is `checked`. A disabled track is announced as disabled. There is no `invalid` or `required`: for a choice that needs an error message, use a RadioGroup.
- **Small width:** the track does not wrap. Keep the labels short: the example's four one-word segments fit a 340 px screen at the medium size.

The colours are palette names and the metrics are the button size tokens, so a theme restyles the control. [Restyling the controls](/components/restyling) lists them.

## When to use something else

- When the choice changes which panel is shown, use [Tabs](/components/tabs).
- When each choice needs a sentence, or the form needs an error message, use a [RadioGroup](/components/radio-group).
- Past five choices, use a [Select](/components/select).
- For choices that are not exclusive, use [Chips](/components/chip).

## Next

[TextInput and TextArea](/components/text-input) are the fields for words a person types.
