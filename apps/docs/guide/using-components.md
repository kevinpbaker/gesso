---
description: Build a screen from gesso-components, know what each control brings with it, and know what stays your job.
---

# Using components

`gesso-components` is the library you build screens from:
<!-- proof:components words -->fifty-eight<!-- /proof --> components, each

with its own page under [Components](/components/). Every one is themed,
operable from the keyboard, and announces its role, name and state to an
assistive technology.

The editor below is five of them, editing one product in Juniper's shop.
Tab through it: the fields take focus in order, Space flips the switch,
and the select opens and chooses from the keyboard alone. Change a value
and Save turns on.

<LiveExample id="usingcomponents" height="400" />

<<< @/src/examples/UsingComponentsExample.tsx#editor

## What a control brings with it

The screen gives each control a value and a way to change it, with
`bind`, and stops there. Everything else comes with the component:

- **The label**, placed and styled, and used as the accessible name.
- **A focus ring** on the element that takes focus, legible over any
  surface.
- **Hover and press states** from theme tokens, so you name no colour.
- **The keyboard the platform expects**: Space and Enter on a checkbox,
  arrows and typeahead in a select, Escape to dismiss.
- **`role`, `label`, `value` and `states`**, so the spec beside this
  example finds the switch by asking for a switch.

That last point is what the tests on this site are written against:

```ts
expect(ui.getByRole('switch')).toHaveSemantics({ role: 'switch', name: 'Show in the shop' });
```

There is no second definition of a control. The tree a screen reader
reads is the tree a test queries ([Testing](/guide/testing)).

## Controlled, or not

Every input takes either form. Give it `value` and `onChange` and it
shows what you give it. Give it `defaultValue` and it keeps its own:

```tsx
<TextInput label="Name" value={name} onChange={next => (name.value = next)} />
<TextInput label="Name" defaultValue="Speckled mug" />
```

`bind(name)` is the first line in one spread, and the example uses it
for every control. What happens when a parent passes only `value`, or
both, is in [Who owns a value](/guide/inputs-and-outputs#who-owns-a-value).

## Finding the one you need

The Components section of the sidebar groups them by job: actions,
inputs, data, navigation, overlays, layout, media and feedback. Each page
shows the component live, the props that matter, and how it behaves with
the keyboard and a screen reader. The [overview](/components/) explains
the contract that all of them share.

Overlays flip and shift at the viewport's edge, follow their anchor
through a scroll, and trap focus where they should. A `Dialog` gives
focus back to whatever opened it.

## Styling one

Components take their colours from the theme, not from props. A
`backgroundColor` prop on every control would fork the theme at every
call site. They do take layout:

```tsx
<TextInput label="Name" width={percent(100)} flexGrow={1} marginTop={8} />
```

They also take `rootModifiers`, which attaches a modifier to the
component's own root instead of to a box around it. A modifier needs that
to see the control's real geometry: a `measure` on a wrapper measures
the wrapper. Declare a modifier once at module scope. Its options are
compared by value, but a handler among them is a new argument each time
it is a new function.

A control that must look different from the rest of the application
gets a different theme for that subtree, not a colour prop. See
[Themes and the environment](/appearance/themes-and-the-environment).

## When to build your own

A component is an ordinary function that returns elements, so you can
build anything the library does from the same parts. `interactive()` and
`focusRing()` come from `gesso-core`, and the library's controls use
them.

Follow the library's rule: emit `role`, `label` and `states` from the
first version you write. Adding semantics to a finished screen is
expensive, and a control without them is invisible to a screen reader
and to every test.

## Next

[Forms](/guide/forms) groups controls like these, checks their values,
and refuses a bad submit.
