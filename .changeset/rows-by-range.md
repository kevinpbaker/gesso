---
'gesso-framework': minor
'gesso-components': minor
---

`DataGrid` and `DataTable` can show rows that are not in memory. Give either one a `source`, made with `rowSource`, and it loads the rows as they are scrolled to, sorts and filters them where they are kept, and needs no request ids:

```tsx
const orders = rowSource({
  load: (query: RowQuery<string>) => shop.request.orders(query),
  by: order => order.id,
  filter: ''
});

<TextInput label="Find" onChange={text => orders.filterBy(text)} />
<DataGrid columns={COLUMNS} source={orders} />
```

`load` is asked for `{ start, limit, sort, filter }` and answers `{ rows, total }`, from a channel request, a `fetch` or an array. `pagesOf(rows, { matches, compare })` is that answer for an array, on either thread. `orders.edit(index, change, save)` draws a change at once and puts it back when the save is refused, `orders.error` says why a load or a save failed, and `orders.loading`, `reload` and `retry` do what they say. The rows on screen stay until their replacement has loaded, a late answer is dropped, and what a fast scroll passes over is never asked for.

Also:

- A `DataGrid` column with `sortable` sorts from its header, and from the keyboard with Alt+Shift+Up and Alt+Shift+Down. A grid without a source is told what to draw with `sort`, and asks through `onSortChange`.
- `onRowsInView` on `DataGrid` and `DataTable` says which rows are mounted as the person scrolls.
- `rowCount` and `getValue` on `DataGrid`, and `rows` on `DataTable`, are now optional, because a `source` takes their place.
