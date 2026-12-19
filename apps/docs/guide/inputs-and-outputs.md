---
description: Declare what a component takes and what it sends, pass each from a parent, and decide who owns a value a control changes.
---

# Inputs and outputs

A component takes inputs and sends outputs, and both arrive as cells.
An input is a cell that the framework feeds from whatever the parent
passed. An output is a cell that holds whatever the parent gave to be
called, and `emit` calls it.

<LiveExample id="inputsoutputs" height="300" />

Each row on that shelf is one `ProductRow`. It takes a product and a
count as inputs, and sends `onAdd` when you press Add. The shelf above
the rows hears every row through one stream and keeps the basket.

A note on words. Elements have props: `width`, `color` and `onClick` on a
`<box>` become properties of a node. Components have inputs and outputs.
The parameter a function component receives is called `inputs` in the
guide, the library and the examples, and its type is `Inputs<...>`.

## Declaring inputs

The type of the first parameter says what the component takes. Every
member arrives as a cell, whether the parent passed a value or an
Observable.

<<< @/src/examples/InputsOutputsExample.tsx#declare

- A member typed as a function is an output.
- A member that admits `undefined` is optional. `input(inputs.inBasket, 0)`
  gives it a default that keeps following the source.
- A component with no inputs at all is written `function Name(): UiChild`.

## Reading and binding

The body runs once, so bind inputs instead of reading them. Pass the
cell, or a `computed` over it, to a node's prop, as `name`, `price` and
`note` do above. Read `.value` in a handler, where the current value is
what you want: the Add button reads `inputs.product.value` when it is
pressed. A `.value` read in the body is a snapshot, and the framework
warns once if that snapshot goes stale. [Cells and
bindings](/guide/cells-and-bindings) covers `computed` in full.

## Sending outputs

Fire an output with `emit`, from as many places as the component needs.
The component never calls the handler itself:

<<< @/src/examples/InputsOutputsExample.tsx#emit

When the parent passed nothing, the emission reaches nobody, and that is
not an error. A component that wants to react to its own output reads
it as a stream through `events`: `inputs.onAdd.events`.

## Receiving outputs

A parent passes a function, as it always could. Or it passes
`into(subject)` and receives the output as a stream:

<<< @/src/examples/InputsOutputsExample.tsx#receive

A stream is what lets a list of rows send into one place, a slider's
output be debounced, or a child's output go straight to a channel
command. It is wrapped in `into` because a bare `Subject` is an
Observable, and an Observable passed to a component is read as an input
that the parent feeds to the child, which is the opposite direction.

## Class components

A class declares inputs as `@Input()` fields made with `input()`, and
outputs as `@Output()` fields made with `output()`:

```ts
@Define('quantity-stepper')
class QuantityStepper extends Component {
  @Input() step = input(1);
  @Output() changed = output<[quantity: number]>();
}
```

The framework wires both the same way. The decorators let a reader tell
the two directions apart.

## Who owns a value

A control that shows a value and changes it has two forms.

- **Controlled:** the parent passes `value` and hears every change
  through `onChange`. The parent owns the state.
- **Self-managed:** the parent passes `defaultValue`, or nothing, and
  the control owns the state. It still reports changes.

`controlled()` implements that contract, and throws when a parent passes
both, because two owners is a bug:

```ts
const value = controlled({
  component: 'QuantityStepper',
  name: 'value',
  source: inputs.value,
  initial: inputs.defaultValue,
  fallback: 1,
  onChange: inputs.onChange
});
```

A `value` with no `onChange` has nobody to own it, so it is where the
control starts, and the control owns it from there. A new `value` from
the parent starts it again. So a mock drawn as a moment,
`<Switch checked={true} />`, is still a switch a person can use.

A new `defaultValue` also starts the control again, but only while the
parent does not own the value and the person has not changed it. What
a person typed is never undone by a default that was worked out again.
Passing nothing again keeps what the control holds.

When the owner is a local cell, `bind` is the spread:
`<Slider {...bind(volume)} />` passes the cell as `value` and writes
changes back into it. A control whose value has another name takes that
name as the second argument: `<Switch label="Show in the shop"
{...bind(listed, 'checked')} />`. When the value belongs to a channel,
pass the view key and the command: `bind(shop.view.query,
shop.send.setQuery)`.

## Where the framework helps you

- A body that reads an input with `.value` and never hears it change
  gets one warning, naming the component, the input and the field that
  moved.
- A `text` bound to something that is not text gets one warning.
- The [node inspector](/tooling/inspecting-a-node) names the cell a
  bound property comes from, so you can trace a value on screen to the
  input that fed it.

## Next

[Text](/guide/text) is how the strings these components show are
measured, wrapped and clamped.
