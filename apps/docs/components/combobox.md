---
description: 'Combobox: a text field that filters a list as you type, for one value or several, from a list someone searches rather than reads.'
---

# Combobox

A value chosen by typing. Use it when the list is one someone searches
rather than reads: forty customers, two hundred tags. Typing narrows the
list to the options that match, best first, and the highlight walks the
matches while the caret stays in the field.

<LiveExample id="combobox" height="420" />

<<< @/src/examples/ComboboxExample.tsx#combobox

Tab into Customer and type `ghana`: Kwame Asante is found by a keyword,
and Enter chooses him. In Tags, type `trade` and press Enter: Wholesale
is added and the list stays open for the next tag. Backspace in the
empty field takes the last tag off. Archived is disabled, so it is
listed but cannot be chosen.

## One value or several

Without `multiple`, the combobox holds one value, like a
[Select](/components/select) you can type into: `value`, `defaultValue`
and `onChange`. Choosing closes the list, and the field shows the
chosen label.

With `multiple`, it holds several: `values`, `defaultValues` and
`onValuesChange`. Each choice toggles one value and the list stays
open. The chosen values are drawn inside the field, before the
text, each with its own remove button.

Either way, supplying a value makes the combobox controlled, as with
every control in the library.

A `ComboboxOption` is a `value` and a `label`, plus an optional `detail`
drawn quieter beside the label (a handle, a team), `keywords` it also
answers to, and `disabled`. A label longer than the list is wide is cut
short with an ellipsis inside the list, so it never runs past the edge
or pushes the chosen option's tick out of its column.

## Matching

What was typed is matched against each label, case-insensitively, and
ranked: a label that starts with it, then one with a word that starts
with it, then one that contains it anywhere, then an option with a
keyword that contains it. Within a rank the options keep their own
order. `filterCombobox(options, query)` is the same function, exported
for a caller that wants to show a count or test its own options.

A single combobox showing its own value's label lists everything, since
the label is what's chosen, not a search for it. Focusing the field
selects that label, so the first character typed starts a new search.

## Results from somewhere else

A list too long to hand the component, such as every order the shop
has taken, is searched where it lives. Pass `onQueryChange` to hear the
text as it is typed, send it to the search, and pass what comes back as
`options` with `filter={false}`, so the combobox shows the results as
they are instead of filtering them again:

```tsx
<Combobox
  label="Order"
  filter={false}
  options={found}
  onQueryChange={query => orders.send.find(query)}
  onChange={id => (order.value = id)}
/>
```

The label shown for a chosen value is looked up in the current
`options`, so a search that moves on can leave the field blank. To keep
a value shown, keep its option in the list.

## Props

| Prop             | Type                                  | Default        | What it does                                                                                  |
| ---------------- | ------------------------------------- | -------------- | --------------------------------------------------------------------------------------------- |
| `options`        | `readonly ComboboxOption[]`           | required       | The options. Declare the array once.                                                          |
| `value`          | `string`                              | none           | The chosen value, `''` for none, when the app owns it.                                        |
| `defaultValue`   | `string`                              | none           | The value to start on, when the combobox owns it.                                             |
| `onChange`       | `(value: string) => void`             | none           | Called with the value chosen.                                                                 |
| `multiple`       | `boolean`                             | `false`        | Several values: each choice toggles one, and the list stays open.                             |
| `values`         | `readonly string[]`                   | none           | The chosen values in `multiple`, when the app owns them.                                      |
| `defaultValues`  | `readonly string[]`                   | none           | The values to start on in `multiple`, when the combobox owns them.                            |
| `onValuesChange` | `(values: readonly string[]) => void` | none           | Called with the values after a choice or a removal.                                           |
| `label`          | `string`                              | `''`           | Drawn above the field, and the name of the field and the list.                                |
| `labelHidden`    | `boolean`                             | `false`        | The label still names the field but isn't drawn.                                              |
| `placeholder`    | `string`                              | `''`           | Drawn in the empty field.                                                                     |
| `description`    | `string`                              | `''`           | Shown under the field and read after its name.                                                |
| `error`          | `string`                              | `''`           | What's wrong, shown in place of the description; implies `invalid`.                           |
| `invalid`        | `boolean`                             | `false`        | Draws the border in `danger` and adds the `invalid` state.                                    |
| `required`       | `boolean`                             | `false`        | Adds the `required` state. It enforces nothing.                                               |
| `disabled`       | `boolean`                             | `false`        | Refuses typing and presses, and greys the field.                                              |
| `emptyText`      | `string`                              | `'No matches'` | Shown in the list when nothing matches.                                                       |
| `onQueryChange`  | `(query: string) => void`             | none           | Called with the text as it's typed, for a list searched somewhere else.                       |
| `filter`         | `boolean`                             | `true`         | Filters `options` by what's typed. `false` shows them as given, already narrowed by a search. |
| `listHeight`     | `number`                              | `280`          | The list's tallest before it scrolls. The highlight is kept in view as it moves.              |
| `ref`            | `UiNodeRef`                           | none           | Receives the field, for focusing it or anchoring something to it.                             |

## Behaviour

**Keyboard.** The field is one tab stop, and focus never leaves it: a
highlight walks the list instead.

| Key         | What it does                                                                |
| ----------- | --------------------------------------------------------------------------- |
| Typing      | Filters the list, opening it                                                |
| `Down`      | Opens the list, or moves to the next option that can be chosen              |
| `Up`        | Opens the list, or moves to the previous one                                |
| `Enter`     | Chooses the highlighted option. Single closes; `multiple` toggles and stays |
| `Escape`    | Closes the list. With it closed, puts back the chosen label                 |
| `Backspace` | In `multiple`, with the field empty, takes off the last value               |
| `Tab`       | Closes the list and moves on                                                |

The highlight stops at the ends rather than wrapping, and starts on the
chosen value when it's listed. Leaving the field closes the list and
puts back what's chosen, whatever was typed.

**Screen readers.** The field is a `combobox`, `expanded` or
`collapsed` with the list. It names the highlighted option as its
`activeDescendant`, so a screen reader announces each option as the
highlight reaches it. While the list is open the field `controls` it,
and its `autocomplete` is `list`. The list is a `listbox` of `option`s,
each numbered with `posInSet` and `setSize` and marked `selected` when
chosen. In `multiple`, the chosen values are a `list` inside the field,
each with a button named `Remove <label>`.

**Small widths.** The list opens under the field, as wide as it is but never narrower than
180 pixels, lined up with the field's start edge: its left in
left-to-right text and its right under `textDirection="rtl"`, so a list
wider than a narrow field grows the way the field's text runs. It flips
above the field when there is no room below. The example works at 340 px.

## When to use something else

- When the list is short enough to read, a [Select](/components/select)
  is better: it shows every answer the moment it opens and needs no
  typing.
- For commands rather than values, use a
  [CommandPalette](/components/command-palette), which ranks its
  matches the same way.

## Next

[DatePicker](/components/date-picker) is the next input: a date chosen
from a calendar or typed.
