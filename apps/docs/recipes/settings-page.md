---
description: 'Build a settings screen from library controls: grouped cards, one record behind every control, a setting that disables another, and a Reset that puts everything back.'
---

# A settings page

A settings page is a screen made only of controls. This recipe builds the support inbox settings for Sam, who answers Juniper Ceramics' customers: three groups of controls, one record that holds every value, one setting that disables another, and a Reset button.

<LiveExample id="recipesettings" height="640" />

Turn off `Email digest` and `Digest frequency` turns off with it. Change a few settings, and the line beside Reset counts them. Press Reset to put them all back.

## The record first

Write down what the screen changes before you write any element:

<<< @/src/examples/RecipeSettingsExample.tsx#shape

Every part of the screen reads this one shape: each control, the rule between two of them, the change count and Reset. None of them needs to know which control made a change.

## One cell for the whole record

<<< @/src/examples/RecipeSettingsExample.tsx#store

You could give each control its own cell. Then Reset writes five cells, the change count reads five, and whatever saves the screen collects five. One record is one thing to write, read and save.

Every write replaces the whole record, so `field` gives each control a `computed` over its own value. A `computed` emits only when its result changes, so moving the slider does not rebind the text field. [Cells and bindings](/guide/cells-and-bindings) explains what a binding costs.

`settingsStore` is a plain function, called once in the component. When a second screen needs the same settings, move them to a service, as [state and services](/guide/state-and-services) shows.

## The screen

<<< @/src/examples/RecipeSettingsExample.tsx#screen

### A card per group

[`Card`](/components/card) draws a titled surface and gives it `role="group"` with the title as its name. A screen reader then names the group before the controls in it, and not a flat run of five controls. See [semantics](/access/semantics) for how the tree records it.

`TextInput` takes its help as `description`, which a screen reader reads after the field's name. `Switch` and `Slider` have no such prop, so the small `Setting` helper draws the sentence under them.

### Each control is bound, not assigned

`value={field('displayName')}` follows the record, so a write moves the control, whatever made the write. That is why Reset is one assignment and not a sweep over five controls.

### One setting disables another

The `Select`'s `disabled` is a `computed` over the digest switch's value. No handler keeps the two in step, because both values are in the same record.

A disabled [`Select`](/components/select) refuses the pointer and the keyboard, and a screen reader hears that it is unavailable. Do not leave a control live and ignore what it reports: the person sees a choice that does nothing.

### Reset knows when there is nothing to reset

`changed` counts the fields that differ from `DEFAULTS`. Reset is disabled while the count is 0, and the line beside it says how many settings changed. Both read the one record.

## Which control for which choice

Each [component page](/components/) ends with when to use something else, so pick a control there.

## Next

[A dialog flow](/recipes/dialog-flow) asks before a destructive action and gives the keyboard a clear path through the dialog and back.
