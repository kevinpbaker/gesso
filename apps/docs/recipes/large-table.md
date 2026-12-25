---
description: 'Build a request log of 100,000 rows that sorts from its header, keeps one chosen row through a sort, and mounts only the rows on screen.'
---

# A table over 100,000 rows

This recipe builds the request log of Juniper Ceramics' payments API: 100,000 requests in a table that sorts from its header and keeps one chosen row. The screen is about forty lines, and none of them is about scrolling, because `DataTable` mounts only the rows on screen.

<LiveExample id="recipetable" height="360" />

Press a header to sort by it: ascending, then descending, then back to the order the requests arrived in. Click a row, or tab into the table and use the arrows, Page Up, Page Down, Home and End. The line under the table names the chosen request, and still names it after a sort.

The recipe uses [DataTable](/components/data-table), so read that page first for the props. It assumes that the data is in memory as an array. For a set too large to hold, [a grid over rows on a server](/recipes/server-rows) loads the rows as they are scrolled to.

## The data

<<< @/src/examples/RecipeTableExample.tsx#data

The log comes from a seeded generator (`seeded` in the sample kit), not from `Math.random`. The table is the same on every load, so the spec can name the row that a sort puts first.

The array is built once, at module scope. The data does not belong to the screen, and a component that is created twice must not build it twice.

## The columns

<<< @/src/examples/RecipeTableExample.tsx#columns

The columns are declared once, beside the data. Each one makes three decisions:

| Field     | What it decides                                                                                                                                                       |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compare` | Whether the column sorts. A header without one takes no click, no focus and no keys.                                                                                  |
| `width`   | A grid track. `minmax(0, fr(1))` lets the route take the space that the fixed columns leave, and shrink below its text. The header and every row share the one track. |
| `cell`    | What a row shows. The third argument is the colour to draw in: the row's colour, and the selection colour while the row is chosen.                                    |

Bind that colour in every cell. A text style can carry a colour of its own, and a cell that ignores the colour it is handed can stay dark on a dark selection.

## The screen

<<< @/src/examples/RecipeTableExample.tsx#table

**The chosen row belongs to the screen.** It is one `internalState` cell, passed back to the table as `selectedRow`. It holds an index into `rows`, not a position on screen, so a sort moves the highlight with the request. The detail line reads `REQUESTS[chosen.value]`, the same number that the highlight uses, so the two cannot disagree.

**The sort belongs to the table.** Nothing else on this screen sets it, so the screen passes no sort prop. When something else must set it, such as a saved view or a link that opens the table sorted, pass `sort` and `onSortChange` as the [DataTable](/components/data-table) page shows.

**`rowHeight` is what a row really is.** Rows of `bodySmall` text are 28 px tall here. The table places rows that it has not measured at this height, so a wrong value makes the scrollbar settle as the reader scrolls.

## What stays mounted

At the size that this page embeds it, the table mounts 14 rows at the top of the data and 17 after a scroll of 20,000 px. With the header, cells and texts, that is 148 nodes and 175 nodes, out of 100,000 rows. The spec beside the example pins both figures, measured with the test text measurer, so a browser's window is a row or two different.

The rest of the data is two spacer boxes, one for the rows above the window and one for the rows below. The scroll range is the row count times `rowHeight`, corrected by the rows that have been measured, so the scrollbar is the right size on the first frame. [Virtualization](/layout/virtualization) explains the window in full.

This has three effects on your code:

- **A row that scrolls out of view is gone,** and its cells with it. Anything that must outlive a row belongs in the screen's state, as the chosen row does.
- **The keyboard reaches every row.** End goes to request 100,000, which is not mounted until the table scrolls to it.
- **A screen reader hears the whole set**, as [DataTable](/components/data-table#what-a-screen-reader-hears) explains.

A sort is the one step that costs in proportion to the data. It compares all 100,000 rows once when the sort changes, and the table keeps the order until the rows or the sort change again. To measure your own screen, use [frames and phases](/tooling/frames-and-phases).

## Next

[A grid over rows on a server](/recipes/server-rows) is the next recipe: the same window over rows that are not in memory, sorted and filtered where they are kept. [DataTable](/components/data-table) has every prop and the full keyboard map, and [Tree](/components/tree) applies the same window to data that nests.
