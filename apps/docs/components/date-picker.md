---
description: 'DatePicker: a calendar date chosen from a month, kept as a YYYY-MM-DD string, from the keyboard or the pointer.'
---

# DatePicker

A calendar date, chosen from a month: a delivery date, a class, the day
the shop reopens. The value is a `YYYY-MM-DD` string, `''` for none,
because a calendar date is not an instant: a `Date` at local midnight,
read back in UTC, is the day before, and a string has no time zone to
be a day out in.

<LiveExample id="datepicker" height="520" />

<<< @/src/examples/DatePickerExample.tsx#date-picker

Each date bounds the other through `min` and `max`. Open Reopens on and
press Down: the cursor moves a week, and Enter takes it. Open Closed
from and press PageDown: a month on is past the reopening, so the
cursor stops there.

## Bounds and an empty date

`min` and `max` are followed while the calendar is open, not worked
out once for each month shown, so a bound that moves, a due date's
`min` following its start, dims and announces the right days at once.

`clearable` is on by default, so the calendar offers Clear, which
reports `''`. Turn it off for a date that must always have a value. A
value that is not a real date shows the placeholder, muted as an empty
one is, rather than text that looks chosen.

The date arithmetic is exported for an app that works in the
same strings: `parseIsoDate`, `isoDate`, `todayIso`, `addDays`,
`addMonths`, `monthGrid` and `formatDate`.

## Props

| Prop           | Type                      | Default      | What it does                                                                                       |
| -------------- | ------------------------- | ------------ | -------------------------------------------------------------------------------------------------- |
| `value`        | `string`                  | none         | The date, `YYYY-MM-DD` or `''`, when the app owns it.                                              |
| `defaultValue` | `string`                  | none         | The date to start on, when the picker owns it.                                                     |
| `onChange`     | `(value: string) => void` | none         | Called with the date chosen, or `''` from Clear.                                                   |
| `label`        | `string`                  | `''`         | Drawn above the trigger, and the name of the trigger and the calendar.                             |
| `labelHidden`  | `boolean`                 | `false`      | The label still names the trigger but isn't drawn.                                                 |
| `placeholder`  | `string`                  | `'No date'`  | Drawn in the trigger with no date.                                                                 |
| `description`  | `string`                  | `''`         | Shown under the trigger and read after its name.                                                   |
| `error`        | `string`                  | `''`         | What's wrong, shown in place of the description; implies `invalid`.                                |
| `invalid`      | `boolean`                 | `false`      | Draws the border in `danger` and adds the `invalid` state.                                         |
| `required`     | `boolean`                 | `false`      | Adds the `required` state. It enforces nothing.                                                    |
| `disabled`     | `boolean`                 | `false`      | Refuses presses and keys, and greys the trigger.                                                   |
| `min`, `max`   | `string`                  | `''`         | The earliest and latest dates that can be chosen. Days outside are greyed and refused.             |
| `weekStart`    | `number`                  | the locale's | The first day of a week, `0` for Sunday to `6` for Saturday. Monday where the platform cannot say. |
| `clearable`    | `boolean`                 | `true`       | Offers Clear, to go back to no date.                                                               |
| `today`        | `string`                  | local date   | The date that counts as today. For a spec or a demo that must show the same month.                 |
| `locale`       | `string`                  | runtime's    | A language tag for the names of days and months.                                                   |
| `ref`          | `UiNodeRef`               | none         | Receives the trigger.                                                                              |

## Behaviour

**Keyboard.** On the trigger, `Enter`, `Space` or `Down` opens the calendar on the
chosen date, or on today when there is none. The calendar is a dialog
that traps focus, and focus starts in the grid of days. It opens under
the trigger, lined up with the trigger's start edge: its left in
left-to-right text and its right under `textDirection="rtl"`.

| Key                  | What it does                                      |
| -------------------- | ------------------------------------------------- |
| `Left`, `Right`      | The day before or after                           |
| `Up`, `Down`         | The same day a week before or after               |
| `Home`, `End`        | The first or last day of the week                 |
| `PageUp`, `PageDown` | The same day a month before or after              |
| With `Shift`         | A year before or after                            |
| `Enter`, `Space`     | Chooses the day and closes                        |
| `Escape`             | Closes without choosing                           |
| `Tab`                | The month buttons, the grid, then Today and Clear |

Left and Right follow where the days are drawn. Under
`textDirection="rtl"` the week runs from the right, so Left is the day
after and Right the day before; Up and Down are weeks either way.

The cursor never leaves `min` and `max`; a move past either stops on it.
Its ring is drawn in the focus ring's colour, so it still shows on the
chosen day, whose fill is the accent.
A month move keeps the day where the month has it and takes the month's
last day where it doesn't. Closing, for any reason, hands focus back to
the trigger.

**Screen readers.** The trigger is a `combobox`, `expanded` or `collapsed`, whose value is
the date read out in full ("Tuesday, October 20, 2026"). The calendar is
a `dialog` holding a `grid` named for its month; its rows are `row`s,
the weekday names `columnheader`s, and the days `gridcell`s named in
full and marked `selected` when chosen. The grid holds focus and names
the day under the cursor as its `activeDescendant`, so a screen reader
reads each day as the arrows reach it. The month name above the grid is
a polite live region, so turning the page is announced.

**Small widths.** In a narrow row the trigger gives way, as a select does: a long date or
placeholder is cut short with an ellipsis before the chevron instead of
running past the border. The calendar's seven day columns are 34 px
each, so it fits a 340 px screen.

## When to use something else

- For a date someone knows by heart and types faster than they find,
  such as a date of birth, use a [TextInput](/components/text-input)
  with your own parsing.
- For a time of day as well as a date, pair the DatePicker with a
  [Select](/components/select) of times.

## Next

[Inspector](/components/inspector) gathers many of these inputs into a
panel of properties for the item selected.
