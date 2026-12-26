---
description: 'Show and edit a spreadsheet of any size with DataGrid: cells a person walks with the keyboard and edits in place, frozen columns and rows, row headers, formulas, ranges, copy and paste.'
---

# DataGrid

`DataGrid` is a spreadsheet: rows and columns of values that a person
walks with the keyboard and edits where they sit. Use it when every row
has the same shape and the cells are values to change. When the rows are
records to choose between, use [DataTable](/components/data-table).

<LiveExample id="datagrid" height="400" />

<<< @/src/examples/DataGridExample.tsx#grid

Click a Stock cell, type a new count and press Enter. The Value beside
it and the total in the last row change, because both are formulas. Scroll
sideways and the Product column stays.

## The application keeps the values

The grid holds no data. It asks `getValue` for the cells in view, and
reports a committed edit, a cleared cell or one value of a paste through
`onCellChange`. Straight after, it reads that cell back: write the value
in `onCellChange` and it is drawn on the same frame, refuse it and the
old value comes back.

The grid is windowed on both axes, so a sheet of 100,000 rows by 50
columns mounts only the cells in view. A scroll calls `getValue` for
each cell that comes into view, so keep it cheap.

When data changes for a reason the grid did not cause, such as a reload
or a total that follows a cell, change `revision` to read the cells in
view again:

```tsx
<DataGrid
  columns={COLUMNS}
  rowCount={rows}
  getValue={read}
  revision={version}
  onCellChange={(row, column, value) => {
    write(row, column, value);
    version.value += 1;
  }}
/>
```

## Rows that are loaded, sorted and filtered {#source}

Give the grid a `source` instead of `rowCount` and `getValue` when the
rows are not all in memory. A `rowSource` loads them as they are
scrolled to, and has whoever holds them do the sorting and filtering:

```tsx
const orders = rowSource({
  load: query => shop.request.orders(query),
  by: order => order.id
});

<DataGrid columns={COLUMNS} source={orders} />;
```

A cell shows what its row holds under the column's `key`, or what
`getValue` makes of it when you pass that too. Until its row has loaded a
cell draws a bar, cannot be edited, and is announced as loading. Rows in
memory work the same way, and need no wait.
[A grid over rows on a server](/recipes/server-rows) builds a whole
screen, with a filter and edits.

A column with `sortable` sorts from its header: ascending, descending,
then the data's own order. Without a source the grid has no rows to sort,
so `sort` says which header has the arrow, and `onSortChange` asks you to
sort the data and change `revision`.

A copy, a cut, a clear or a paste over rows that have not loaded loads
them first, up to 10,000 rows. `formulas` and `source` cannot be used
together, because a total would miss the rows that are not loaded.

## Rows in groups {#groups}

A `source` with a `group` puts its rows under headings that open and
close, one for each value of that column:

```tsx
const orders = rowSource({
  load: query => shop.request.orders(query),
  by: order => order.id,
  group: 'status'
});
```

A heading is a row of the grid with one cell across it, so rows are
numbered with the headings counted. `groupLabel` says what a heading
reads, in place of its value. [Rows in groups](/recipes/grouped-rows)
has the whole of it, and what a server answers.

## Frozen columns, frozen rows and row headers

`frozenColumns` keeps that many columns at the start in view while the
rest scroll sideways, and `frozenRows` does the same for rows under the
header.

`rowHeader` adds a column of row headers at the start. `true` numbers
the rows from 1, as the example does, and a function names each row.
A click on a row header selects its row.

```tsx
<DataGrid {...sheet} rowHeader={row => orders[row].id} rowHeaderWidth={64} frozenRows={1} />
```

## Formulas

With `formulas`, a stored value that starts with `=` is a formula. The
cell shows the result, drawn through the column's `format`, and the
editor opens on the formula. A reference is a column letter and a row
number: `A` is the first column whatever its `key`, and `1` is the first
row. Ranges such as `B1:D6`, the usual operators and SUM, AVERAGE, MIN,
MAX, COUNT, COUNTA, IF, AND, OR, NOT, ROUND, ABS, CONCAT, LEN, UPPER and
LOWER work as in a spreadsheet.

The grid works every formula in view out again after each commit,
clear, cut and paste, so the example needs no `revision`. An error shows
its code, such as `#DIV/0!` or `#REF!`, in the theme's danger colour.

A copy takes a formula's result, not its text.

## Resizing columns

A person drags the edge of a column's header, double-clicks it to fit
the widest value in view, or presses Alt+Shift with Left or Right. A
column with `resizable: false` refuses all three. To keep the widths,
own them with `columnWidths`, and the grid asks for each new one through
`onColumnResize`:

```tsx
<DataGrid
  {...sheet}
  columnWidths={widths}
  onColumnResize={(key, width) => (widths.value = { ...widths.value, [key]: width })}
/>
```

## Props

| Prop                 | Type                                                   | Default  | What it does                                                                                     |
| -------------------- | ------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------ |
| `columns`            | `readonly DataGridColumn[]`                            | required | The columns, and the sheet's geometry. Read once, when the grid is built.                        |
| `source`             | `RowSource<T, F>`                                      | none     | Rows loaded as they come into view: the row count, the values and the sort. Read once.           |
| `groupLabel`         | `(heading: RowHeading) => string`                      | none     | What the heading of a group says. Its value, through its column's `format`, when left out.       |
| `rowCount`           | `number`                                               | `0`      | How many rows there are. Bound, so the data may grow and shrink. Not used with a `source`.       |
| `getValue`           | `(row: number, column: string) => string`              | none     | The stored value of one cell, asked only for cells in view. Required without a `source`.         |
| `sort`               | `RowSort \| null`                                      | none     | Which header has the arrow, in a grid without a `source`.                                        |
| `onSortChange`       | `(sort: RowSort \| null) => void`                      | none     | Called with the order a header or a key asked for, `null` for the data's own.                    |
| `onRowsInView`       | `(first: number, last: number) => void`                | none     | Called with the first and last row mounted: those in view, and a few beyond each edge.           |
| `onCellChange`       | `(row: number, column: string, value: string) => void` | none     | A committed edit, a cell cleared or cut, or one value of a paste. The grid reads that cell back. |
| `revision`           | `unknown`                                              | none     | Change it when the data changes for a reason the grid did not cause, and the cells are re-read.  |
| `frozenColumns`      | `number`                                               | `0`      | How many columns at the start stay in view while the rest scroll. Read once.                     |
| `frozenRows`         | `number`                                               | `0`      | How many rows at the top stay below the header while the rest scroll. Read once.                 |
| `rowHeader`          | `boolean \| ((row: number) => string)`                 | `false`  | A column of row headers at the start: `true` numbers the rows, a function names them. Read once. |
| `rowHeaderWidth`     | `number`                                               | `48`     | The row header column's width. Read once.                                                        |
| `columnWidths`       | `Record<string, number>`                               | none     | Column widths by `key`, when the application owns them. Supplying it makes them controlled.      |
| `onColumnResize`     | `(column: string, width: number) => void`              | none     | Called with a column's new width at each step of a drag, a fit, or Alt+Shift and an arrow.       |
| `formulas`           | `boolean`                                              | `false`  | Work out a value that starts with `=` as a formula, and show its result. Read once.              |
| `activeCell`         | `DataGridCell`                                         | none     | The active cell, when the application owns it. Supplying it makes it controlled.                 |
| `defaultActiveCell`  | `DataGridCell`                                         | none     | The cell to start on, for a grid that owns its own. The first cell when neither is given.        |
| `onActiveCellChange` | `(cell: DataGridCell) => void`                         | none     | Called with the cell a key or a click moved to.                                                  |
| `selection`          | `DataGridRange`                                        | none     | The selected range, when the application owns it. Supplying it makes it controlled.              |
| `defaultSelection`   | `DataGridRange`                                        | none     | The range to start with, for a grid that owns its own. The active cell alone when neither.       |
| `onSelectionChange`  | `(range: DataGridRange) => void`                       | none     | Called with the range Shift, a drag, Ctrl+A, Escape or a paste asked for.                        |
| `rowHeight`          | `number`                                               | `28`     | Every row's height. Read once.                                                                   |
| `headerHeight`       | `number`                                               | `32`     | The header row's height. Read once.                                                              |
| `readOnly`           | `boolean`                                              | `false`  | No cell may be edited, whatever its column says. The active cell still moves.                    |
| `disabled`           | `boolean`                                              | `false`  | Takes no focus, no pointer and no key, and dims the text.                                        |
| `label`              | `string`                                               | `'Grid'` | The grid's accessible name.                                                                      |
| `ref`                | `UiNodeRef`                                            | none     | Receives the node that is the grid, for focusing it or reading where it is scrolled to.          |

Every prop takes a plain value or an Observable of one. The layout props
on [the components overview](/components/) apply too. The full list is in
the [API reference](/reference/api).

### `DataGridColumn`

| Field       | Type                           | Default   | What it does                                                                            |
| ----------- | ------------------------------ | --------- | --------------------------------------------------------------------------------------- |
| `key`       | `string`                       | required  | The column's identity: what `getValue`, `onCellChange` and a `DataGridCell` name.       |
| `header`    | `string`                       | required  | The header's text, and the column's accessible name.                                    |
| `width`     | `number`                       | required  | Width in pixels: the starting width, or the fallback for one `columnWidths` leaves out. |
| `minWidth`  | `number`                       | `40`      | The narrowest a person can resize the column to.                                        |
| `resizable` | `boolean`                      | `true`    | Whether a person may resize the column.                                                 |
| `editable`  | `boolean`                      | `false`   | Whether a person may change this column's cells.                                        |
| `sortable`  | `boolean`                      | `false`   | Whether a person may sort the rows by this column.                                      |
| `align`     | `'start' \| 'center' \| 'end'` | `'start'` | Where the value sits in its cell, in the header and in every row.                       |
| `format`    | `(value: string) => string`    | none      | How a value is drawn and announced. The editor opens on the stored value, not on this.  |

A `DataGridCell` is `{ row, column }`: the row's index from 0 and a column's `key`. A `DataGridRange` is
`{ from, to }`, two opposite corners, where `from` is the corner the range grew from.

`activeCell` and `selection` work as every controlled prop does: pass
the value and its `on...Change` to own it, or a `default...` to let the
grid own it. Passing both throws an error that names the component.
Whatever moves the active cell collapses the range onto it.

## Keyboard and pointer

The grid is one tab stop. The active cell is outlined inside it, and
whatever moves the active cell scrolls it into view.

| Key                 | What it does                                                           |
| ------------------- | ---------------------------------------------------------------------- |
| Up, Down            | The cell above or below                                                |
| Left, Right         | The cell beside, mirrored under right to left                          |
| Home, End           | The first or last cell of the row                                      |
| Ctrl+Home, Ctrl+End | The first cell of the grid, or the last; Cmd works as Ctrl does        |
| Alt+Shift+Right     | Widen the active cell's column by 10 pixels; Alt+Shift+Left narrows it |
| Alt+Shift+Up        | Sort by the active cell's column, ascending; Alt+Shift+Down descending |
| Page Up, Page Down  | As many rows as the viewport shows                                     |
| Shift and any above | Stretch the range from the active cell instead of moving it            |
| Ctrl+A              | Select every cell, leaving the active cell where it is                 |
| Escape              | Collapse a range onto the active cell                                  |
| Tab, Shift+Tab      | The next or previous cell in the row; off either end, out of the grid  |
| Enter, F2           | Edit the active cell, on its current value                             |
| a character         | Edit the active cell, replacing its value with that character          |
| Delete, Backspace   | Clear every editable cell in the range                                 |
| Ctrl+C              | Copy the range as tab-separated text, a line per row                   |
| Ctrl+X              | Copy the range, then clear its editable cells                          |
| Ctrl+V              | Paste tab-separated text from the active cell across and down          |

On the heading of a group, these keys do something else:

| Key          | What it does                                          |
| ------------ | ----------------------------------------------------- |
| Enter, Space | Open the group, or close it                           |
| Right        | Open it; Left closes it, mirrored under right to left |
| Up, Down     | The row above or below, in the column you came from   |
| Ctrl+C       | Copy what the heading says                            |

A range over a heading copies the rows and not the heading, and a paste
steps over it.

While a cell is being edited, the arrows, Home and End move the caret,
and these keys close the editor:

| Key            | What it does                                  |
| -------------- | --------------------------------------------- |
| Enter          | Commit, and move to the cell below            |
| Tab, Shift+Tab | Commit, and move to the next or previous cell |
| Escape         | Put the old value back                        |

Keys stop at the grid's edges, except Tab: off the end of a row it
leaves the grid, so a long sheet does not trap a keyboard user. A cell
that cannot be edited ignores Enter, F2, typing and Delete.

A double click edits a cell and a drag selects a range. A paste fills
from the active cell, stops at the edges and skips read-only cells,
through [`ShellService`](/structure/shell-services): a worker has no
clipboard of its own.

## What a screen reader hears

Focus stays on the grid, and the active cell is its active descendant,
so a screen reader reads each cell as the keyboard reaches it.

| What        | Value                                                                                                          |
| ----------- | -------------------------------------------------------------------------------------------------------------- |
| Role        | `grid`, on the node that takes focus and scrolls                                                               |
| Name        | `label`                                                                                                        |
| Size        | `rowCount` and `columnCount` on the grid: every row and column in the data                                     |
| Active cell | the grid's `activeDescendant`, and the `selected` state on the cell                                            |
| Range       | the `selected` state on every cell in it                                                                       |
| Header row  | `role="row"`, named `Column headers`, with `rowIndex` 1                                                        |
| Header cell | `role="columnheader"`, named by the column's `header`, with its `columnIndex`                                  |
| Sorted by   | a `description` of `sorted ascending` or `sorted descending`, on that header                                   |
| Row         | `role="row"`, with `rowIndex` its place among all rows, the header counted                                     |
| Cell        | `role="gridcell"`, named by its value as drawn, with `columnIndex` its column                                  |
| Group       | a row with one `gridcell`, named by its label and its number of rows, with the `expanded` or `collapsed` state |
| Row header  | `role="rowheader"`, named by its number or `rowHeader`'s text, `columnIndex` 1                                 |
| Corner      | `role="columnheader"`, named `Row`, heading the row header column                                              |
| Read-only   | the `readonly` state, on every cell that cannot be edited, and on a `readOnly` grid                            |
| Loading     | the `busy` state, on the grid and on each cell still waiting, named `Loading`                                  |
| Disabled    | `disabled`, on the grid                                                                                        |
| Editor      | `role="textbox"`, named by the column's `header`, while a cell is being edited                                 |

Each row and cell says where it sits in the whole sheet, not among the
mounted cells, and the mirror writes that as `aria-rowindex` and
`aria-colindex` (see [Semantics](/access/semantics)).

## At a small width, and the limits

At a small width the grid scrolls sideways, and the frozen columns and
row headers stay. The example scrolls at 340 pixels.

An input method cannot start an edit from the grid, because the browser
composes only into an editable element. Press Enter or F2 first, then
compose in the editor. A drag with a finger may scroll rather than
select, and a column cannot yet be selected from its header.

## When to use something else

- Rows that are records to sort and choose: [DataTable](/components/data-table).
- A nested hierarchy: [Tree](/components/tree).
- A long list of rows that are not cells: [LazyList](/components/lazy-list).

## Next

[Tree](/components/tree) shows nested rows that open and close, with the
same one-tab-stop keyboard model.
