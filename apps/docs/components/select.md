---
description: 'Select: one value chosen from a list that opens below the field, from the keyboard or the pointer.'
---

# Select

One value, chosen from a list that opens below the field. Use it when
the options are too many to sit on the page and the answer is exactly
one of them: a shipping method, a team member, a country.

<LiveExample id="select" height="420" />

<<< @/src/examples/SelectExample.tsx#select

Tab onto either field and leave the pointer alone: Enter, Space or an
arrow opens the list, the arrows walk it, a letter jumps to the option
it starts, Enter chooses, and Escape closes without choosing. Ship with
is controlled, and the line under it changes with the value. Packed by
keeps its own value, starts empty, and is invalid until someone is
chosen.

## Controlled or uncontrolled

```tsx
// Controlled: your app owns the value, and the field shows it.
<Select label="Ship with" options={SHIPPING} value={shipping} onChange={next => (shipping.value = next)} />

// Uncontrolled: the select owns the value, and reports changes if asked.
<Select label="Ship with" options={SHIPPING} defaultValue="tracked" onChange={next => save(next)} />
```

Which of the two applies is decided once, when the component is built,
from whether `value` was supplied. Passing both throws an error naming
the component.

A controlled select draws the value it is handed, and `onChange` is a
request: choosing an option closes the list whatever your app then
writes back. An uncontrolled select keeps its own value and still
calls `onChange`.

A value that matches no option leaves the field blank rather than
throwing, and blank is not the placeholder: the placeholder is for the
empty string.

## Options in groups

Options next to each other with the same `group` are one group. The
list draws the group under a heading, and a screen reader announces the
group by that name as the highlight enters it:

```ts
const SHIPPING: readonly SelectOption[] = [
  { value: 'standard', label: 'Standard post', group: 'Post' },
  { value: 'tracked', label: 'Tracked post', group: 'Post' },
  { value: 'courier', label: 'Next-day courier', group: 'Courier' },
  { value: 'same-day', label: 'Same-day courier', group: 'Courier', disabled: true }
];
```

A heading is not an option. The arrows, `Home`, `End` and type-ahead
skip it, and a letter matches only option labels. An option without a
`group` is in no group. Keep the options of one group together: the
same `group` later in the list starts a second group with the same
heading.

## Showing what an option would do

The highlight in the open list follows the arrows, a letter and the
pointer, as a menu's does, so `Enter` takes the option under the
pointer. `onHighlight` hears each move, with the option's value, and
`null` once the list closes, whether by a choice, `Escape` or a press
outside. A disabled option is never highlighted. It is for showing what
choosing an option would do while the person is still deciding: a glaze
list that tints the product photo beside it as the highlight moves.

## Props

| Prop           | Type                              | Default     | What it does                                                                  |
| -------------- | --------------------------------- | ----------- | ----------------------------------------------------------------------------- |
| `options`      | `readonly SelectOption[]`         | required    | The options, in the order they are drawn. Declare the array once.             |
| `value`        | `string`                          | none        | The chosen value, when the app owns it. Supplying it makes it controlled.     |
| `defaultValue` | `string`                          | none        | The value to start on, when the select owns it. Supplying both throws.        |
| `onChange`     | `(value: string) => void`         | none        | Called with the value the select would take, on a click, a key and a jump.    |
| `label`        | `string`                          | `''`        | Drawn above the trigger, and the accessible name of the trigger and the list. |
| `placeholder`  | `string`                          | `'Choose…'` | Drawn in the trigger while the value is the empty string.                     |
| `inherited`    | `string`                          | none        | The option in force while none is chosen: the list opens on it and ticks it.  |
| `disabled`     | `boolean`                         | `false`     | Refuses clicks and keys, greys the text, and marks the subtree unavailable.   |
| `invalid`      | `boolean`                         | `false`     | Draws the trigger's border in `danger` and adds the `invalid` state.          |
| `required`     | `boolean`                         | `false`     | Adds the `required` state. It enforces nothing: validity is the app's.        |
| `ref`          | `UiNodeRef`                       | none        | Receives the trigger node, for focusing it or anchoring something to it.      |
| `onHighlight`  | `(value: string \| null) => void` | none        | The option the open list highlights, as it moves; null when the list closes.  |

A `SelectOption` has these fields:

| Field      | Type      | Default  | What it does                                                                              |
| ---------- | --------- | -------- | ----------------------------------------------------------------------------------------- |
| `value`    | `string`  | required | What `onChange` reports and `value` is compared against. Also the row's key.              |
| `label`    | `string`  | required | Drawn on the row, the row's accessible name, and what the trigger shows when chosen.      |
| `disabled` | `boolean` | `false`  | Draws the label in the disabled foreground token, makes the row inert, and skips the keys |
| `group`    | `string`  | none     | The heading of the group the option is in. See "Options in groups" below.                 |

Every prop takes a plain value or an Observable of one. The
[shared layout props](/components/#layout-is-yours) land on the
select's outer column, and `rootModifiers` on the field, beside the
focus ring, because that is the node that takes focus.

## Behaviour

**Keyboard.** The field is one tab stop. Opening the list traps focus
in it, so nothing above the select sees these keys; closing it, for any
reason, hands the keyboard back to the field.

While the list is closed, with focus on the trigger:

| Key                 | What it does                                                         |
| ------------------- | -------------------------------------------------------------------- |
| `Enter`             | Opens the list                                                       |
| `Space`             | Opens the list, or is part of a type-ahead search already under way  |
| `Down`              | Opens the list                                                       |
| `Up`                | Opens the list                                                       |
| A printed character | Type-ahead: chooses the next option matching the search, not opening |

While the list is open:

| Key                 | What it does                                               |
| ------------------- | ---------------------------------------------------------- |
| `Down`              | The next option that can be chosen, wrapping at the end    |
| `Up`                | The previous one, wrapping at the start                    |
| `Home`              | The first option that can be chosen                        |
| `End`               | The last option that can be chosen                         |
| `Enter`             | Chooses the highlighted option and closes                  |
| `Space`             | The same, or part of a type-ahead search already under way |
| `Escape`            | Closes without choosing, and returns focus to the trigger  |
| A printed character | Type-ahead: moves the highlight to the next match          |

Opening the list puts the highlight on the chosen option, so the walk
starts at the value. The chosen option also carries a tick, because
once the highlight moves off it nothing else would show which one is
chosen. The walk, Home, End and a letter skip disabled options. How a
letter finds its option, and when it goes to the page's shortcuts
instead, is on [Type-ahead in a select](/components/select-type-ahead).

**Screen readers.**

| What     | Value                                                                                      |
| -------- | ------------------------------------------------------------------------------------------ |
| Trigger  | `combobox`, named by `label`, on the node that takes focus                                 |
| Value    | `valueText`, the chosen option's `label`. No `valueNow`: the value is not a number         |
| States   | `expanded` while the list is open, `invalid` while `invalid`, `required` while `required`  |
| List     | `listbox`, named by the same `label`                                                       |
| Option   | `option`, named by the option's `label`, with `posInSet` and `setSize` over the whole list |
| Chosen   | `selected`, on the one option that matches the value                                       |
| Disabled | `disabled` on the trigger or on an option marked so, and the subtree under it is inert     |

An option's own text has no record of its own, so a screen reader does
not read the row and its text twice. `posInSet` and `setSize` count the
whole list, disabled options included: the first of four options is "1
of 4" whether or not the fourth can be picked.

**Small widths.** A select is as wide as its value where there is room,
and gives way where there is not: its least width is nothing, and the
value is cut short with an ellipsis before the chevron. Three selects
sharing a row with `flexGrow: 1` and `flexBasis: 0` share it however
long a value one of them shows. A `minWidth` passed in still wins.

**The list.** The list is drawn in the overlay layer above the app,
anchored below the field with a 4 px gap. At the bottom of the window
it flips above the field, and it shifts sideways to stay on screen. It
is cut to the room the window has and its rows scroll, with the
highlighted option kept in view. A press or a wheel anywhere outside
closes it. It takes its theme from the field, so it is dark inside a
dark panel.

## When to use something else

- For two or three options with room to show them all, use a
  [RadioGroup](/components/radio-group): every answer is visible
  without a gesture.
- For commands rather than a value, use a [Menu](/components/menu): a
  menu does something and forgets, a select keeps showing what was
  picked.
- For a list someone searches rather than reads, or for several values,
  use a [Combobox](/components/combobox).

## Next

[Combobox](/components/combobox) is a select you can type into, for a
list too long to read.
