---
description: 'Checkbox: a box the user ticks, controlled or self-managing, with its props, keyboard map and semantics.'
---

# Checkbox

A `Checkbox` is a box the user ticks, for an option that is on or off on its own: gift wrap, a receipt by email, a permission in a list. The whole row is the control, so the label is part of the hit target and the accessible name.

<LiveExample id="checkbox" height="280" />

<<< @/src/examples/CheckboxExample.tsx#checkbox

Tick "Gift wrap" and the total follows. "I have read the care card" is `required`, so it is drawn with the `danger` border and announced as `invalid` until it is ticked. "Email me a receipt" keeps its own value, and "Insure the parcel" is disabled.

## Props

| Prop             | Type                         | Default | What it does                                                                             |
| ---------------- | ---------------------------- | ------- | ---------------------------------------------------------------------------------------- |
| `checked`        | `boolean`                    | none    | The value, when the application owns it. Supplying this makes the box controlled.        |
| `defaultChecked` | `boolean`                    | none    | The starting value, when the box owns it. Supplying this makes the box self-managing.    |
| `onChange`       | `(checked: boolean) => void` | none    | Called with the value the box would take, on a click and on a bound key.                 |
| `label`          | `string`                     | `''`    | Drawn beside the box, and used as the accessible name.                                   |
| `disabled`       | `boolean`                    | `false` | Refuses clicks and keys, greys the label, and marks the subtree unavailable.             |
| `invalid`        | `boolean`                    | `false` | Draws the box's border in `danger` and adds the `invalid` state.                         |
| `error`          | `string`                     | `''`    | Shown under the box and read after its name. A non-empty one also marks the box invalid. |
| `required`       | `boolean`                    | `false` | Adds the `required` state. It does not enforce anything: validity is the application's.  |
| `ref`            | `UiNodeRef`                  | none    | Receives the node that is the control, for focusing it or anchoring something to it.     |

Neither `checked` nor `defaultChecked` has a default in the sense of a
value the component substitutes: supplying neither leaves the box
self-managing and starting unticked. Supplying both throws.

Every prop takes a plain value or an Observable of one, and the layout
props on [the library page](/components/) apply here too.

## Controlled and uncontrolled

```tsx
// Controlled: the application owns the value, and the box shows it.
<Checkbox label="Wrap lines" checked={wrap} onChange={next => (wrap.value = next)} />

// Uncontrolled: the box owns the value, and reports changes if asked.
<Checkbox label="Wrap lines" defaultChecked onChange={next => save(next)} />
```

The controlled form is the one to reach for, because it is the only one
where the value in the box and the value in your state cannot disagree.
It also lets the application decline: `onChange` fires, and if nothing
writes back then the box does not move.

The uncontrolled form is for a control whose value nothing else needs:
one `internalState` cell inside the component instead of one in your
store. It still calls `onChange`, so it is not a black box, but the
value lives and dies with the control.

## Behaviour

| Key     | What it does    |
| ------- | --------------- |
| `Space` | Toggles the box |
| `Enter` | Toggles the box |

- **Focus:** the row is one tab stop and draws the control focus ring. Both keys toggle, so a keyboard user need not know which one this framework chose. A disabled box takes neither.
- **Screen reader:** the role is `checkbox` and the name is `label`. The states are `checked`, `invalid` and `required`, and they follow the value as it changes. A disabled box is announced as disabled. The label text inside the row has no record of its own, so nothing is read twice.
- **Small width:** a long label wraps beside the box rather than pushing the row wider.

## When to use something else

- When the option takes effect at once, rather than on a form's submit, use a [Switch](/components/switch).
- When exactly one of several options is chosen, use a [RadioGroup](/components/radio-group).
- For a row of filters over a list, use [Chips](/components/chip).

## Next

[Switch](/components/switch) is the control for a setting that takes effect the moment it changes.
