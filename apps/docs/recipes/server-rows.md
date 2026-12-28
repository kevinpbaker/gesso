---
description: 'Build a grid over rows kept somewhere else: loaded as they are scrolled to, sorted and filtered where they are kept, and edited with the change put back when it is refused.'
---

# A grid over rows on a server

This recipe builds Juniper Ceramics' stockroom: 100,000 pieces in a grid that holds only the ones near the screen. The stockroom sorts and filters them, on the thread or the server that has them, and a count typed into a cell is saved from there.

<LiveExample id="recipeserverrows" height="420" />

Scroll a long way at once to see rows arrive. Press a header to sort, find a product by name, and type a new Count over an old one. The stockroom refuses a count over 99, and the old one comes back.

The piece that makes this work is `rowSource`. When all your rows are in memory and none are edited, [DataTable](/components/data-table) takes them as an array and needs nothing from this page.

## What the screen asks for

The screen asks for one range at a time, as a `RowQuery`, and gets back a `RowPage`. Both are plain data, so they cross a channel as they are:

<<< @/src/examples/RecipeServerRowsExample.tsx#contract

| `RowQuery` | Holds                                                            |
| ---------- | ---------------------------------------------------------------- |
| `start`    | The first row wanted, counted after the filter and the sort      |
| `limit`    | How many rows are wanted                                         |
| `sort`     | `{ column, direction }`, or `null` for the data's own order      |
| `filter`   | Whatever you filter by: a text here, or a record of the choices  |
| `group`    | What the rows are [grouped by](/recipes/grouped-rows), or absent |

A `RowPage` is `{ rows, total }`. The total counts every row that passes the filter, which is how the grid knows how far it scrolls.

## The screen

<<< @/src/examples/RecipeServerRowsExample.tsx#screen

**`load` is the whole protocol.** A channel [`request`](/structure/channels-and-the-barrier#request) already answers with a promise, so there are no request ids to keep. `load` can also be a `fetch`: it is handed an `AbortSignal` as its second argument, which aborts when the answer is no longer wanted.

**`by` tells one row from another.** It is how a table finds the chosen row again when a reload has moved it.

**The grid takes the source.** `source` gives it the row count, the values and the sort. A cell shows what its row holds under the column's `key`, and a header with `sortable` asks the source for another order.

**The filter waits for the typing to stop.** Each `filterBy` is a new question, and `debounced` asks it once for a word instead of once for a letter.

## The stockroom

<<< @/src/examples/RecipeServerRowsStore.ts#store

`pagesOf` answers a `RowQuery` from an array. It filters and sorts once for each new question and cuts every page from that. It knows a changed array by its identity, so replace the array, as `recount` does, instead of writing into it. A column sorts by the value under its key, numbers by size and text by the language's own order. Pass `compare` for a column that needs another order.

Over a database, write `page` as a query: the filter is the `WHERE`, the sort is the `ORDER BY`, and `start` and `limit` are the range. Finish the `ORDER BY` with a unique column, or two pages can show the same row.

## What is loaded, and when

- **The rows in view come first,** then a screenful above and below them.
- **What a fast scroll passes over is never asked for.** At most four requests are out at once, and the next is chosen when one lands, from the rows in view by then.
- **The rows on screen stay until their replacement has come,** after a sort, a filter or `reload()`. A sort and a filter then start at the top, and a reload stays where the person is.
- **A late answer is dropped.** It never lands over a newer question.
- **About 10,000 rows are kept.** The furthest from view go first, and are loaded again when they are scrolled back to. `keep` and `pageSize` change both numbers.

## Edits and failures

`edit` draws the change at once and then saves it. When the save rejects or answers `false`, the change is taken back. When it answers with a row, as `recount` does, that row is drawn, so a value the server corrects is the one on screen. `saving` counts the edits still on their way.

Edits of one row are saved one at a time, in the order they were made, so the last one typed is the one that stays. The next save starts when the one before it is answered, from the row as it then is: a change that was refused is not in it. Give a save that might never be answered a timeout, since the edits after it in that row wait for it. Edits of different rows do not wait for each other.

An edited row stays where it is, also when its new value sorts elsewhere. Call `reload()` to put it in its place.

While a cell is being edited, a sort, a filter or a reload that has loaded waits for the editor to close, so what is typed is saved to the row it was typed on.

`error` holds the message of whatever failed last, a load or a save, and `report` puts one of your own there. A page that failed to load is not asked for again until `retry()`, or `reload()` as the button here calls. A failure while nothing reads `error` goes to [`onError`](/structure/errors-and-the-overlay).

## Rows already in memory

`load` can answer straight away instead of with a promise, and the rows are then drawn on the same frame. That gives a `DataGrid` over an array its sorting and its filter:

```tsx
const products = rowSource<Product>({
  load: pagesOf(PRODUCTS),
  by: product => product.id
});

<DataGrid columns={COLUMNS} source={products} />;
```

The sort runs on the thread that calls `pagesOf`. For a very long array, keep it on the application worker, as the stockroom does.

## The limits

`total` is required, so an API that only gives a cursor to the next page does not fit: the grid has to be able to ask for its middle. Rows sort by one column at a time. An edited cell is text, so turn it into what the row holds before you pass it on, as `recount` does with `Number`.

## Next

[Rows in groups](/recipes/grouped-rows) puts the rows under headings that open and close. [A virtualized feed](/recipes/virtualized-feed) is a list of entries of different heights that grows at both ends. [DataGrid](/components/data-grid) has every prop and key of the grid.
