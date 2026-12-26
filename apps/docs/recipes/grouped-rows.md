---
description: 'Put the rows of a DataGrid or a DataTable in groups under headings that open and close, for an array in memory or for millions of rows on a server, with sorting, filtering, editing and the keyboard as before.'
---

# Rows in groups

This recipe puts a year of Juniper Ceramics' sales in groups: by category, which is a column, or by month, which is worked out from one. Each group has a heading that says how many sales it holds and opens to show them.

<LiveExample id="recipegroupedrows" height="420" />

Click a heading, or go to it with the arrows and press Enter. Sort by Price, and each group is sorted on its own. Change the grouping, and the grid goes back to its top.

Groups are a part of [`rowSource`](/recipes/server-rows), so both [DataGrid](/components/data-grid) and [DataTable](/components/data-table) have them, and rows in memory work the same way as rows on a server.

## The screen

<<< @/src/examples/RecipeGroupedRowsExample.tsx#screen

**`group` names what the rows are grouped by.** It is a column's `key`, or a name of your own, as `month` is. `groupBy` changes it later, and `groupBy(null)` takes the groups away.

**`groupsOpen: false` starts with the headings alone.** Leave it out and every group starts open. `setOpen(value, open)` opens or closes one group, and `setAllOpen(open)` all of them. A group stays as it was through a sort, a filter and a reload.

**`groupValue` makes a group out of a row** when no column holds it: the month of a date, the first letter of a name, a price band. The groups come in the order of their values, with an empty value last. Pass `compare` under the same name for another order.

**`groupLabel` is what a heading says.** Without it a heading shows the group's value, through the `format` of its column in a `DataGrid`.

**`total` counts the rows that pass the filter.** `rowCount` is how many rows the grid has now, so it counts the headings and leaves out what is closed.

## An index is a place in the grid

A heading takes a row of the grid. So with groups, the row in `onCellChange`, in `activeCell` and in `onSelect` is a place among headings and rows together, and closing a group changes the places below it. The source goes by the same places:

```tsx
onCellChange={(row, column, value) =>
  sales.edit(row, { [column]: value }, sale => shop.request.save(sale))
}
```

`sales.row(index)` is the row at a place, and `undefined` for a heading. `sales.groupAt(index)` is the heading as a `RowHeading`, `{ by, value, count, open }`, and `null` for a row. An edit that is still being saved stays with its row, wherever a group that opens or closes puts it.

## Groups on a server

When the rows are grouped, `load` is asked for them that way: the query has a `group`, and the answer has every group in it.

```ts
load({ start: 0, limit: 100, sort: null, filter: '', group: 'category' });
// answers
({
  rows: [], // the first 100 rows, a whole category after another
  total: 48_200,
  groups: [
    { value: 'Bowls', count: 12_050 },
    { value: 'Glazes', count: 36_150 }
  ]
});
```

- **The rows come group by group,** and in the order of `sort` within each. In a database that is `ORDER BY category, …`.
- **`groups` is every group, in the same order,** each a `RowGroup` with the number of its rows after the filter: a `GROUP BY` with a `COUNT`. Every answer has it, not only the first.
- **`start` counts rows alone.** Which groups are closed is never sent, and headings are not counted.

The counts are what let the grid place a row that has not loaded. They must add up to `total`, and a value must not come twice. `error` says which of these an answer got wrong.

`pagesOf` answers all of this from an array, so an application worker that serves its rows with it needs no change.

## What is loaded

Only rows in view are loaded, so the rows of a closed group are not. With `groupsOpen: false` a table of a million rows loads one page and its headings, and then the rows that somebody opens.

Closing a group loads nothing and forgets nothing: open it again and its rows are still there, for as long as the source [keeps them](/recipes/server-rows#what-is-loaded-and-when).

While a cell is being edited, a group that the application opens or closes waits for the editor to close, as a sort does.

## Copying and pasting

A copy of a range in a `DataGrid` leaves the headings out, and a paste steps over them, so ten lines go into ten rows whatever is between them. The rows of a closed group are not part of a range over its heading.

## The limits

Rows are grouped one level deep: there are no groups inside a group. A heading holds its label and its count, and no totals of its columns. A row whose value in the grouped column is edited stays where it is until `reload()`, as one in a sorted column does.

## Next

[A grid over rows on a server](/recipes/server-rows) has the rest of `rowSource`. For data that nests to any depth, use [Tree](/components/tree).
