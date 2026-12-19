---
description: 'Show a list of any length with LazyList: only the rows in view exist, the count and the data can change, and the keyboard walks the whole list.'
---

# LazyList

`LazyList` is a list of any length of which only the rows in view
exist. A hundred thousand items cost about a dozen nodes, the arrows
walk all of them, and every row says where it really sits. Use it for a
long sequence of one kind of row: orders, messages, log lines.

<LiveExample id="lazylist" height="330" />

<<< @/src/examples/LazyListExample.tsx#list

Scroll the orders: rows are built as they come into view and dropped as
they leave. Choose To pack and the list shows fewer rows and different
orders, without moving. Click the list and press End: the last order is
chosen, and the list scrolls to a row that was not mounted until then.

## A function of the index

`item` is a function from an index to a row, not a list of children.
That is what makes the list lazy: nothing is built for a row nobody can
see. The list calls `item` once each time a row is mounted.

The list mounts the rows in the viewport and `overscan` rows on each
side. The rest is two spacers whose height comes from
`estimatedItemExtent`, corrected by each row once it is measured. So:

- Building the list costs the same for 25 rows and for 100,000.
- The scrollbar settles as rows are measured. Set `estimatedItemExtent`
  to the height your rows really are, and it barely moves.
- A row that scrolls out of view is gone. Anything it holds that must
  last belongs in the application's state, not in the row.

The list needs a definite height, from `height` or from `flexGrow` in a
parent that has one, as any scroll container does. Everything on
[Overflow and scrolling](/layout/overflow-and-scrolling) applies to it,
and [Virtualization](/layout/virtualization) explains the engine,
`LazyColumn`, underneath.

## When the data changes

Two props tell the list what it cannot work out for itself.

`count` is how many rows there are. It is bound: give it a cell, as the
example does, and the list follows it.

`revision` is any value that changes when what an index means changes:
a sort, a filter, a page of data arriving. The mounted rows are drawn
again against the new data, in place, so the list does not jump. The
example passes the view, which changes both the count and the meaning.

When the rows can move, give `itemKey` a stable identity per row, so a
row keeps its node when the list shifts.

## The chosen row

Pass `selectedIndex` with `onSelect` to own the chosen row, as the
example does, or `defaultSelectedIndex` to let the list own it. Passing
both throws an error that names the component. The example clears the
choice when the view changes, because the same index then names a
different order.

The list scrolls to a row the keyboard or a click reaches, not to an
index the application writes. To scroll to those too, such as a search
result, pass `revealSelected`. It follows the row by `itemKey`, so rows
that arrive above it do not pull the list back.

## Props

| Prop                   | Type                                  | Default   | What it does                                                                                          |
| ---------------------- | ------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------- |
| `count`                | `number`                              | required  | How many rows there are. An Observable when the data changes.                                         |
| `item`                 | `(index: number) => UiChild`          | required  | The content of one row. Called once per mount, and again on a new `revision`.                         |
| `estimatedItemExtent`  | `number`                              | `28`      | The height the window assumes for a row it has not measured.                                          |
| `overscan`             | `number`                              | `3`       | Rows mounted beyond each edge of the viewport.                                                        |
| `itemKey`              | `(index: number) => string \| number` | the index | Stable identity per row, so a row keeps its node when the list shifts.                                |
| `revision`             | `unknown`                             | none      | Changes when what an index means changes. The mounted rows are rendered again.                        |
| `selectedIndex`        | `number`                              | none      | The chosen row. Supplying it makes the selection controlled.                                          |
| `defaultSelectedIndex` | `number`                              | none      | The row to start on. `-1`, meaning nothing chosen, when neither prop is given.                        |
| `revealSelected`       | `boolean`                             | `false`   | Scroll to a row the application chooses, as to one the keyboard reached. Read once.                   |
| `onSelect`             | `(index: number) => void`             | none      | Called with the index a click or a key chose.                                                         |
| `onActivate`           | `(index: number) => void`             | none      | Called on Enter or Space with the chosen index. Nothing happens when nothing is chosen.               |
| `label`                | `string`                              | `'List'`  | The list's accessible name.                                                                           |
| `description`          | `string`                              | none      | Said after the name when the list takes focus: what its keys do, where it has keys beyond its arrows. |
| `flush`                | `boolean`                             | `false`   | Drawn as part of the surface it sits in: no border, no background, square corners. Read once.         |
| `hover`                | `boolean`                             | `false`   | Rows light up under the pointer, so the row a click will choose is plain. Read once.                  |
| `ref`                  | `UiNodeRef`                           | none      | Receives the node that is the list, for focusing it or reading where it is scrolled to.               |

Every prop takes a plain value or an Observable of one. The layout props
on [the components overview](/components/) apply too, and the full list
is in the [API reference](/reference/api).

## Keyboard

The list is one tab stop. Focus stays on the list, and the chosen row
is shown by its selection colour and scrolled into view. Selection
follows focus, so there is no second active row to keep in step.

| Key          | What it does                           |
| ------------ | -------------------------------------- |
| Down         | The next row                           |
| Up           | The previous row                       |
| Page Down    | Ten rows down                          |
| Page Up      | Ten rows up                            |
| Home         | The first row                          |
| End          | The last row                           |
| Enter, Space | Calls `onActivate` with the chosen row |

A page is ten rows, because the height of rows the list has not mounted
is not known. Every key stops at the ends rather than wrapping, and in
an empty list no key reports anything. Keys the list does not use, Tab
among them, go on to the application.

## What a screen reader hears

| What       | Value                                            |
| ---------- | ------------------------------------------------ |
| Role       | `list`, on the node that takes focus and scrolls |
| Name       | `label`                                          |
| Row        | `role="listitem"`, named by the text it draws    |
| Position   | `posInSet`, the row's real index plus one        |
| Size       | `setSize`, the real `count`                      |
| Chosen row | the `selected` state, on that row                |

A mounted row says it is row 4,213 of 100,000, not its place among the
dozen mounted rows. A row has no `label` of its own: its name is the
text `item` drew, so give a row that draws no text something to be named
by.

## At a small width, and the limits

The list is as wide as its parent. Let the widest text in a row shrink,
with `minWidth={0}` and an ellipsis, as the customer name does in the
example, and the rows fit 340 pixels.

The list chooses one row at a time, and has no scroll offset prop: the
reader moves it, or the keyboard through the choice.

## When to use something else

- Rows with fields to line up and sort: [DataTable](/components/data-table).
- Rows that nest: [Tree](/components/tree).
- A short list that never needs windowing: a `column` with
  [`Each`](/guide/lists-and-conditionals).

## Next

[Chart](/components/chart) draws Juniper's monthly sales over time.
