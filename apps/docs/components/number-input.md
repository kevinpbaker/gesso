---
description: 'A number typed or stepped: the props, the two step buttons, what happens to text that is not a number yet, and what it announces.'
---

# NumberInput

`NumberInput` is a number someone types, with two buttons and the arrow
keys for stepping it. Use it when the digits are the point: a quantity,
a weight, a price. Use [Slider](/components/slider) when the range
matters more than the number. It is a field, so what
[TextInput](/components/text-input) says about the caret, the selection
and the clipboard is true here too.

<LiveExample id="numberinput" height="320" />

<<< @/src/examples/NumberInputExample.tsx#numbers

Quantity is controlled, capped at 24, and the line total is worked out
from it. Parcel weight keeps its own value and steps by half a kilo.
Type a letter into either and nothing is reported; then press Tab or
Enter and the field tidies itself up.

## Props

| Prop           | Type                      | Default   | What it does                                                                                                           |
| -------------- | ------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------- |
| `value`        | `number`                  | none      | The value to show. Supplying it makes the field controlled.                                                            |
| `defaultValue` | `number`                  | `0`       | The value to start at, for a field that owns its own. Supplying both throws, naming the component.                     |
| `onChange`     | `(value: number) => void` | none      | Called with a value inside the range and on the step. Typed text outside them waits for blur or Enter to be bounded.   |
| `min`          | `number`                  | unbounded | The bottom of the range. Left out, nothing clamps downwards.                                                           |
| `max`          | `number`                  | unbounded | The top of the range. Left out, nothing clamps upwards.                                                                |
| `step`         | `number`                  | `1`       | What an arrow key and each button move by, and the grid a value is snapped to, counted from `min`.                     |
| `label`        | `string`                  | `''`      | Drawn above the field and used as its accessible name.                                                                 |
| `labelHidden`  | `boolean`                 | `false`   | The label still names the field but is not drawn: for a field whose heading already says what it is.                   |
| `error`        | `string`                  | `''`      | A non-empty string marks the field `invalid`, turns its border to the `danger` token, and draws this message under it. |
| `disabled`     | `boolean`                 | `false`   | Refuses focus, ignores the arrows, and disables both buttons.                                                          |
| `required`     | `boolean`                 | `false`   | Announced as `required`. It validates nothing on its own; the message is `error`'s job.                                |
| `ref`          | `UiNodeRef`               | none      | Receives the node that _is_ the field, rather than the column or the row around it.                                    |

A range with both ends given is what makes `step` a grid: values are
snapped to a multiple of the step counted from `min`, and rounded to
the step's own number of decimal places, so a step of `0.5` cannot
leave `2.5000000000000004` in the field. With an open end there is
nothing to count from, and a value moves by whole steps from wherever
it started instead.

The [shared layout props](/components/#layout-is-yours) land on the component's root, and
`rootModifiers` attaches to the element that _is_ the field. The field
inside grows to fill the row beside the two buttons and never goes below
80 pixels wide. There are no colour props: the field, the buttons and
the message all read the theme.

## Controlled or uncontrolled

```tsx
<NumberInput label="Quantity" value={quantity} onChange={next => (quantity.value = next)} />
<NumberInput label="Quantity" defaultValue={2} />
```

Which form applies is decided once, when the component is built, from
whether `value` was supplied; supplying both throws. A field handed
`value` and no `onChange` starts there and moves on its own, until the
app hands it a new value, and the value it is written is shown
as it is: `min` and `max` bound what a person can produce with the
keyboard, the buttons or the text, not what the app can set. A
value written from outside the range is shown, and the first step from
there lands back inside it.

## The field holds text, your app holds a number

The two are not the same thing while someone is typing, and the
component keeps them apart on purpose. A half-written `-` or `1.` is
not a number yet, so:

- Every keystroke goes into the field's text, and stays there as typed.
- A number is reported only when the text parses, is not blank, and is
  one the field could hold: inside the range and on the step.
- Text that does not parse, or parses to a number outside the range or
  off the step, leaves the value alone. A keystroke is not a decision:
  with `min: 10`, the `1` on the way to `15` is out of range, and
  clamping it there would turn it into `10` under the caret, so the `5`
  made `105`.
- When the field loses focus, or Enter is pressed, it settles what it is
  holding: a number is clamped and snapped and reported, and the text
  becomes the value's own spelling again, which is what stops a field
  being left showing `2.50` or `120` above a `max` of 99. Text that is
  blank or not a number at all goes back to the value the field had,
  and nothing is reported, because nothing changed: a number field has
  no empty value to report, and inventing `0` would be a number nobody
  typed, often not even in range. Enter goes on to the form after
  settling, so a form listening for it still hears it.

## Behaviour

**Keyboard.** The field is the first tab stop, and the two step buttons
follow it, so someone who does not know the arrows work can still press
them.

| Key             | What it does                                                             |
| --------------- | ------------------------------------------------------------------------ |
| Up              | One step up, clamped to `max`                                            |
| Down            | One step down, clamped to `min`                                          |
| Enter           | Settles the text as leaving the field does, then goes on to the form     |
| Everything else | The field's own: the caret, selection, deletion and undo of a text field |

Up and Down step the value instead of moving the caret. Every other key
in [TextInput's table](/components/text-input#behaviour) works here as
it does there, including Home, End and select-all.

**Screen readers.** The field is a `spinbutton` named by `label`. It
reports `valueNow`, `valueMin` and `valueMax`; with no `min` or `max`
the range is negative and positive infinity. `valueText` is the text in
the field, so it can be `"2.50"` while `valueNow` is `2.5`, which is
what the person sees until they leave the field. It is `invalid` while
`error` is set and `required` while `required` is. The step buttons are
named for the field, `Increase Quantity` and `Decrease Quantity`, so
two number fields in one form do not both offer a button called
Increase.

**Small widths.** The field grows to fill the row beside the two
buttons and never goes below 80 px wide. The example works at 340 px.

## When to use something else

- When the range matters more than the exact number, use a
  [Slider](/components/slider).
- For a number that is really an identifier, such as an order number
  or a postcode, use a [TextInput](/components/text-input): it is never
  stepped, and `#4987` is not a number.

## Next

[Select](/components/select) is the next input: one choice from a
list that opens below the field.
