---
description: 'RadioGroup: one choice from a few, as a single tab stop whose arrows move the choice, with its props, keyboard map and semantics.'
---

# RadioGroup

A `RadioGroup` is one choice from a few: delivery, a glaze, a billing period. The group owns the value and draws the options, and it is a single tab stop whose arrows move the choice.

<LiveExample id="radiogroup" height="300" />

<<< @/src/examples/RadioGroupExample.tsx#radiogroup

Click a group and use the arrows. They wrap at the ends and step over "Same-day courier", which is disabled. Delivery is controlled, so the shipping line follows it. The glaze group was given `defaultValue` and `direction="row"`, so it owns its value and lays itself out across.

## Props

| Prop           | Type                      | Default    | What it does                                                                               |
| -------------- | ------------------------- | ---------- | ------------------------------------------------------------------------------------------ |
| `options`      | `readonly RadioOption[]`  | required   | The choices, in order. Each is `{ value, label, disabled? }`.                              |
| `value`        | `string`                  | none       | The chosen value, when the application owns it. Supplying this makes the group controlled. |
| `defaultValue` | `string`                  | none       | The starting choice, when the group owns it.                                               |
| `onChange`     | `(value: string) => void` | none       | Called with the value the group would take, on a click and on a bound key.                 |
| `label`        | `string`                  | `''`       | The group's accessible name. It is not drawn: see below.                                   |
| `disabled`     | `boolean`                 | `false`    | Refuses clicks and keys for the whole group, and marks the subtree unavailable.            |
| `invalid`      | `boolean`                 | `false`    | Adds the `invalid` state to the group and rings each circle in `danger`.                   |
| `error`        | `string`                  | `''`       | What is wrong with the choice, drawn under the options. Non-empty, it implies `invalid`.   |
| `required`     | `boolean`                 | `false`    | Adds the `required` state to the group.                                                    |
| `direction`    | `'row' \| 'column'`       | `'column'` | How the options stack. Read once, when the group renders. The keyboard works either way.   |
| `ref`          | `UiNodeRef`               | none       | Receives the node that is the group, for focusing it or anchoring something to it.         |

`options` is the one required prop in the library's input tier, because a
group with no options is not a control. Values are strings; a form whose
options are keyed by something else maps them at that boundary, which is
where a mapping belongs anyway.

`direction` is read once, when the group renders, as a segmented
control reads its `size`: a row and a column are different elements,
and swapping one for the other under a group that has focus would take
the focus with it. A group that has to change direction changes its
`key`.

An invalid group, whether marked `invalid` or given an `error`, rings
every circle in the `danger` colour, as a checkbox rings its box, so
the group itself says it is wrong and not only the message under it.
The circle the arrows are on keeps the accent while the group has
focus, because where the next key will land is what focus has to show.

Supplying neither `value` nor `defaultValue` leaves the group
self-managing with nothing chosen. Supplying both throws, naming the
component and both props.

Every prop takes a plain value or an Observable of one, including
`options`: a group whose choices arrive from a request is an Observable
of an array, and the rows are rebuilt when it emits. The layout props on
[the library page](/components/) apply here too.

### The label is not drawn

`label` is the accessible name and nothing else. Unlike a checkbox, which
draws its label beside the box, a radio group leaves the visible caption
to you, because a group heading is part of the surrounding form's
typography rather than part of the control. Draw a `<text>` above the
group and pass the same string as `label`, which is what the example
does.

## Controlled and uncontrolled

```tsx
// Controlled: the application owns the choice, and the group shows it.
<RadioGroup label="Delivery" options={DELIVERY} value={method} onChange={next => (method.value = next)} />

// Uncontrolled: the group owns the choice, and reports it if asked.
<RadioGroup label="Delivery" options={DELIVERY} defaultValue="standard" onChange={next => save(next)} />
```

The controlled form is the one to reach for when anything else reads
the choice, as the shipping line does. Every arrow and every click goes
to `onChange` first, and the group shows only what comes back.

## Behaviour

The group is one tab stop, and the options are not tab stops of their own. Inside, the arrows move the choice: selection follows focus.

| Key                       | What it does                                         |
| ------------------------- | ---------------------------------------------------- |
| `ArrowDown`, `ArrowRight` | Chooses the next option, wrapping past the last      |
| `ArrowUp`, `ArrowLeft`    | Chooses the previous option, wrapping past the first |
| `Home`                    | Chooses the first option that can be chosen          |
| `End`                     | Chooses the last option that can be chosen           |

- **Keys:** both axes are bound whichever way the group is laid out. Under `textDirection: 'rtl'`, Left and Right swap. Every key skips a disabled option, and a disabled group answers no key.
- **Focus:** the focus ring is drawn on the group. The chosen option's outline turns to the accent colour while the group has focus, so you can see where the arrows will land.
- **Screen reader:** the group is a `radiogroup` named by `label`, with `invalid` and `required` states; each option is a `radio` named by its label, and the chosen one is `checked`. A disabled group is announced as disabled; a disabled option is greyed and skipped, but its record does not say so.
- **Small width:** a column of options suits a narrow screen. A row of long options can be wider than 340 px, so use `direction="row"` for short labels only.

## When to use something else

- Past five or six options, a [Select](/components/select) takes less room.
- When the options are independent, use [Checkboxes](/components/checkbox).
- For two to five options that switch a view at once, a [SegmentedControl](/components/segmented-control) is more compact.

## Next

[SegmentedControl](/components/segmented-control) is a row of exclusive options drawn as one bar of buttons.
