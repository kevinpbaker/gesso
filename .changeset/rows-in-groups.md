---
'gesso-framework': minor
'gesso-components': minor
---

`DataGrid` and `DataTable` can put their rows in groups, under headings that open and close. Name the column on the `rowSource` they draw:

```tsx
const orders = rowSource({
  load: query => shop.request.orders(query),
  by: order => order.id,
  group: 'status',
  groupsOpen: false
});

<DataGrid columns={COLUMNS} source={orders} />;
```

`orders.groupBy(column)` groups by another column or, with `null`, by none, and `orders.setOpen(value, open)` and `orders.setAllOpen(open)` open and close from your own controls. A heading opens from a click, Enter, Space or the arrows, and is announced as expanded or collapsed. `groupLabel` on either grid says what it reads.

Sorting orders the rows within each group, a filter and a reload keep closed what was closed, and only rows in view are loaded, so a closed group of a million rows costs nothing. The query that `load` is given has a `group`, and its answer then has `groups: [{ value, count }]` beside `rows` and `total`. `pagesOf` answers that for an array, and `groupValue` groups by something no column holds, such as a month.

With groups, an index is a place in the grid with the headings counted, in `onCellChange`, in `selectedRow` and on the source alike. `orders.groupAt(index)` is the heading at one, and `orders.total` counts the rows without them.
