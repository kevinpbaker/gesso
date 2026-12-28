---
description: 'Show records in sortable columns with DataTable: a sticky header, sorting from the header or from the application, a chosen row that survives a sort, and rows mounted only while in view.'
---

# DataTable

`DataTable` shows records in columns that line up: orders, products,
customers. It sorts from its header, keeps one chosen row, and mounts
only the rows in view, so a hundred rows and a hundred thousand cost the
same. Use it when each row is a record with fields to compare.

<LiveExample id="datatable" height="330" />

<<< @/src/examples/DataTableExample.tsx#table

Press a header to sort by it: ascending, then descending, then back to
the order the data came in. Category has no `compare`, so it does not
sort. Choose a row, then sort again: the same product is still chosen,
because the choice is an index into `rows`, not a position on screen.
Lowest stock first writes the same sort a header press asks for.

## Naming the row type

`DataTable` is generic over its row type. A JSX tag cannot carry a type
argument, so name the type once with an instantiation expression, as the
example does, and `columns`, `rows` and `onSelect` are then all typed:

```tsx
const ProductTable = DataTable<Product>;
```

## Columns

Each column names its header, its track `width`, how a cell draws, and
a `compare` if it sorts. The table is one grid, and the header and every
row are subgrids of it, so a column is one track that every row shares.

`columns` is read once, when the table is built: to change the columns,
build a new table. `rows` is bound, so new data and a new row count
arrive as they change.

When the columns have fixed widths that add up to more than the table,
it scrolls sideways, and the header moves with the rows. A table of only
`fr`, `auto` and `percent` columns always fits its width. Under right to
left the columns mirror.

### Colouring a cell

A cell's text belongs to the application, so the table hands each cell
its colour as the third argument to `cell`. Bind it on the text:

```tsx
cell: (product, _index, color) => <text text={product.name} textStyle="bodySmall" color={color} />;
```

It is the control text colour, and the selection text colour while the
row is chosen, so the text stays readable in either theme. A cell that
needs its own colour, such as red for an order that failed, names it
instead.

## Sorting and choosing

The sort and the chosen row are each owned separately. Pass `sort` with
`onSortChange` to own the sort, as the example does, or `defaultSort` to
let the table own it. Passing both throws an error that names the
component. The same is true of `selectedRow` and `defaultSelectedRow`.

A controlled table draws what it is given. A header press calls
`onSortChange`, and the rows reorder only when the value is written
back. That is also why something other than a header, like the button
in the example, can set the sort.

The table scrolls to a row the keyboard or a click reaches. To also
scroll to a row the application chooses, such as a record opened from a
search, pass `revealSelected`. The row comes into view clear of the
sticky header, even when it has never been mounted.

`rowHeight` is the height the table expects of a row it has not measured
yet. A row a few pixels off that estimate is corrected on the next frame.

## Rows that are not in memory {#source}

Give the table a `source` instead of `rows` to load the rows as they are
scrolled to:

```tsx
const orders = rowSource({
  load: query => shop.request.orders(query),
  by: order => order.id
});

<OrderTable columns={COLUMNS} source={orders} />;
```

The source sorts, so a column says `sortable` instead of giving a
`compare`, and `sort` and `defaultSort` are not used. A row still on its
way is drawn as bars, `rowHeight` tall. The chosen row is its index in the
source, and `orders.row(index)` is the record: when a reload moves the
row, `onSelect` gives its new index, or `-1` when it is not among the rows
loaded. [A grid over rows on a server](/recipes/server-rows) has the whole
of `rowSource`.

### Rows in groups {#groups}

A source with a `group` puts its rows under headings that open and
close. A heading is a row of the table, with one cell across its columns
that shows the group's value, or what `groupLabel` makes of it, and how
many rows it has. It is chosen like a row, so `onSelect` can give the
index of one: `orders.groupAt(index)` is then the heading, and
`orders.row(index)` is `undefined`. When a group closes over the chosen
row, its heading is chosen.

For rows in memory, make the source with `pagesOf`.
[Rows in groups](/recipes/grouped-rows) shows both.

## Props

| Prop                 | Type                                    | Default   | What it does                                                                                        |
| -------------------- | --------------------------------------- | --------- | --------------------------------------------------------------------------------------------------- |
| `columns`            | `readonly DataColumn<T>[]`              | required  | The columns, and the table's track list. Read once, when the table is built.                        |
| `rows`               | `readonly T[]`                          | none      | The data, in its natural order. Sorting orders a view of it and leaves the array alone.             |
| `source`             | `RowSource<T, F>`                       | none      | Rows loaded as they come into view, in place of `rows`. Read once.                                  |
| `groupLabel`         | `(heading: RowHeading) => string`       | none      | What the heading of a group says, for a `source` with a `group`. Its value when left out.           |
| `sort`               | `DataTableSort \| null`                 | none      | The sort, when the application owns it. Supplying it makes the sort controlled.                     |
| `defaultSort`        | `DataTableSort \| null`                 | none      | The sort to start with, for a table that owns its own. Supplying both throws.                       |
| `onSortChange`       | `(sort: DataTableSort \| null) => void` | none      | Called with the sort a header press asks for, including `null` for the third press.                 |
| `selectedRow`        | `number`                                | none      | The chosen row, as its index in `rows`. Supplying it makes the selection controlled.                |
| `defaultSelectedRow` | `number`                                | none      | The row to start on. `-1`, meaning nothing chosen, when neither prop is given.                      |
| `revealSelected`     | `boolean`                               | `false`   | Scroll to a row the application chooses, as to one the keyboard reached. Read once.                 |
| `onSelect`           | `(index: number) => void`               | none      | Called with the index in `rows` of the row a click or a key chose.                                  |
| `onActivate`         | `(index: number) => void`               | none      | Called on Enter or Space, with the index of the chosen row. Nothing happens when nothing is chosen. |
| `onRowsInView`       | `(first: number, last: number) => void` | none      | Called with the first and last row mounted: those in view, and a few beyond each edge.              |
| `rowHeight`          | `number`                                | `28`      | The height the window expects of a row it has not measured yet.                                     |
| `columnGap`          | `number`                                | `0`       | Space between the columns, in the header and in every row.                                          |
| `label`              | `string`                                | `'Table'` | The table's accessible name.                                                                        |
| `ref`                | `UiNodeRef`                             | none      | Receives the node that is the table, for focusing it or reading where it is scrolled to.            |

Every prop takes a plain value or an Observable of one. The layout props
on [the components overview](/components/) apply too, and the full list
is in the [API reference](/reference/api).

### `DataColumn<T>`

| Field      | Type                                                                  | Default   | What it does                                                                                                                      |
| ---------- | --------------------------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `key`      | `string`                                                              | required  | The column's identity, and what a `DataTableSort` names.                                                                          |
| `header`   | `string`                                                              | required  | The header's text, and the column's accessible name.                                                                              |
| `cell`     | `(row: T, index: number, color: Observable<UiColorValue>) => UiChild` | required  | The content of one cell. `index` is the row's index in `rows`, not its position. `color` is what its text is drawn in; see below. |
| `width`    | `UiTrackSize`                                                         | `fr(1)`   | The track this column takes: pixels, `percent`, `fr`, `auto` or `minmax`.                                                         |
| `compare`  | `(a: T, b: T) => number`                                              | none      | Orders two rows by this column. A column without it cannot be sorted.                                                             |
| `sortable` | `boolean`                                                             | `false`   | Whether a table with a `source` sorts by this column.                                                                             |
| `align`    | `'start' \| 'center' \| 'end'`                                        | `'start'` | Where the cell's content sits in its track, in the header and in every row.                                                       |

A `DataTableSort` is `{ column, direction }`, where `column` is a
column's `key` and `direction` is `'ascending'` or `'descending'`. No
sort is `null`.

## Keyboard

The table is one tab stop, and every sortable header is another. The
keys move the chosen row, and scroll it into view below the header.

| Key          | What it does                                                                    |
| ------------ | ------------------------------------------------------------------------------- |
| Down         | The next row                                                                    |
| Up           | The previous row                                                                |
| Page Down    | Ten rows down                                                                   |
| Page Up      | Ten rows up                                                                     |
| Home         | The first row                                                                   |
| End          | The last row                                                                    |
| Enter, Space | Calls `onActivate` with the chosen row. On a heading, opens or closes its group |
| Right, Left  | On a heading, opens or closes its group, mirrored under right to left           |

A page is ten rows, because the height of rows the table has not mounted
is not known. Every key stops at the ends rather than wrapping. On a
sortable header, Enter and Space cycle that column's sort. Keys the table
does not use, Tab among them, go on to the application.

## What a screen reader hears

| What        | Value                                                                                                          |
| ----------- | -------------------------------------------------------------------------------------------------------------- |
| Role        | `grid`, on the node that takes focus and scrolls                                                               |
| Name        | `label`                                                                                                        |
| Header row  | `role="row"`, named `Column headers`                                                                           |
| Header cell | `role="columnheader"`, named by the column's `header`                                                          |
| Sorted by   | a `description` of `sorted ascending` or `sorted descending`, on that header alone                             |
| Row         | `role="row"`, with `posInSet` its place in the sorted order and `setSize` the number of rows                   |
| Chosen row  | the `selected` state, on that row                                                                              |
| Group       | a row with one `gridcell`, named by its label and its number of rows, with the `expanded` or `collapsed` state |
| Cell        | `role="cell"`                                                                                                  |

`posInSet` and `setSize` count the whole data set, so a mounted row says
it is row 4,213 of 100,000, not its place among the dozen mounted rows.
The sort direction is a `description`, because `UiSemantics` has no
state for `aria-sort`.

## At a small width, and the limits

Give the narrow columns pixel widths and the text columns
`minmax(0, fr(1))` with an ellipsis, as the example does, and the table
fits 340 pixels. Wider fixed columns scroll sideways instead.

The table sorts by one column at a time and chooses one row at a time.
Sorting `rows` runs `compare` over an array in memory, as
[A table over 100,000 rows](/recipes/large-table) does. A data set too
large to hold belongs in a `source`.

## When to use something else

- Cells that a person edits, as in a spreadsheet: [DataGrid](/components/data-grid).
- Rows that nest: [Tree](/components/tree).
- Rows that are one thing each, with no columns to compare: [LazyList](/components/lazy-list).

## Next

[DataGrid](/components/data-grid) is the editable form: cells instead of
records, with formulas, ranges and copy and paste.
