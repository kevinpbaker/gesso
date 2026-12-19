---
description: "Switch: an on and off control with the checkbox's behaviour and the switch's role, plus its props, keyboard map and semantics."
---

# Switch

A `Switch` is a control that is on or off, for a setting that takes effect the moment it changes. It behaves as a [Checkbox](/components/checkbox) does; the difference is what a screen reader says: on and off for a switch, checked and unchecked for a checkbox.

<LiveExample id="switch" height="240" />

<<< @/src/examples/SwitchExample.tsx#switch

Turn on "Holiday mode": it turns "Take new orders" off and disables it, and the storefront line follows both. "Email me each new order" was given `defaultChecked`, so it owns its value.

## Props

| Prop             | Type                         | Default | What it does                                                                         |
| ---------------- | ---------------------------- | ------- | ------------------------------------------------------------------------------------ |
| `checked`        | `boolean`                    | none    | The value, when the application owns it. Supplying this makes the switch controlled. |
| `defaultChecked` | `boolean`                    | none    | The starting value, when the switch owns it.                                         |
| `onChange`       | `(checked: boolean) => void` | none    | Called with the value the switch would take, on a click and on a bound key.          |
| `label`          | `string`                     | `''`    | Drawn beside the track, and used as the accessible name.                             |
| `disabled`       | `boolean`                    | `false` | Refuses clicks and keys, greys the label, and marks the subtree unavailable.         |
| `ref`            | `UiNodeRef`                  | none    | Receives the node that is the control, for focusing it or anchoring something to it. |

That is the whole of it. There is no `invalid` and no `required`, unlike
the checkbox: a setting that takes effect as you throw it has nothing to
validate against.

Supplying neither `checked` nor `defaultChecked` leaves the switch
self-managing and starting off. Supplying both throws, naming the
component and both props.

Every prop takes a plain value or an Observable of one, and the layout
props on [the library page](/components/) apply here too.

## Controlled and uncontrolled

```tsx
// Controlled: the application owns the value, and the switch shows it.
<Switch label="Notifications" checked={notify} onChange={next => (notify.value = next)} />

// Uncontrolled: the switch owns the value, and reports changes if asked.
<Switch label="Notifications" defaultChecked onChange={next => save(next)} />
```

A setting is usually the controlled case, because something else in the
application reads it: the switch is a view of a value in a store, not the
place the value lives. The uncontrolled form fits a switch whose value
never leaves the screen it is on.

The controlled form is also what makes a rule between two switches
expressible. In the example above, one handler writes both values.

## Behaviour

| Key     | What it does       |
| ------- | ------------------ |
| `Space` | Toggles the switch |
| `Enter` | Toggles the switch |

- **Focus:** the switch is one tab stop. A disabled switch takes neither key, and the arrow keys are not bound, so they pass through to what is listening above.
- **Screen reader:** the role is `switch` and the name is `label`. Its one state is `checked` while on, which a reader says as "on". A disabled switch is announced as disabled.
- **Small width:** the track keeps its size, and a long label wraps beside it.

## When to use something else

- When the option is submitted with a form rather than applied at once, use a [Checkbox](/components/checkbox).
- When one of several options is chosen, use a [RadioGroup](/components/radio-group) or a [SegmentedControl](/components/segmented-control).

## Next

[RadioGroup](/components/radio-group) is the control for a choice of one from several.
