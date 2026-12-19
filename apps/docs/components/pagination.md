---
description: 'Move through a set a page at a time with Pagination: a strip of page numbers that keeps its width, names each control for a screen reader, and leaves the rows to you.'
---

# Pagination

`Pagination` is a strip of page numbers for a set shown a page at a
time. It owns one number, the page, and knows nothing about rows: you
slice your own data and put the strip underneath. Use it when a place in
the set should have a name, such as page 7, that can be linked to and
returned to.

<LiveExample id="pagination" height="360" />

<<< @/src/examples/PaginationExample.tsx#pagination

Page through Juniper's orders and watch the strip: it keeps its width,
the ellipsis never stands for a single page, and Previous and Next go
grey at the ends instead of disappearing.

## The application owns the page

Pass `page` with `onChange`, and slice the rows from the same cell, as
the example does, so there is no second copy of the number. The page is
rarely only the strip's business: the rows are a slice of it, and the
url often holds it too. Or pass `defaultPage` to let the strip own it;
it still calls `onChange`. Passing both throws an error that names the
component.

A `page` outside `1..pageCount` is drawn clamped, and nothing is
reported: handed 99 of 10, the strip draws page 10 and does not call
`onChange(10)`, because nobody pressed anything.

## What gets drawn

The strip is `[previous] [first] [gap] [run] [gap] [last] [next]`, and
which parts appear depends on four props:

| `page` | `pageCount` | `siblings` | `boundaries` | Drawn                    |
| ------ | ----------- | ---------- | ------------ | ------------------------ |
| 1      | 10          | 1          | true         | `‹ 1 2 3 4 5 … 10 ›`     |
| 3      | 10          | 1          | true         | `‹ 1 2 3 4 5 … 10 ›`     |
| 5      | 10          | 1          | true         | `‹ 1 … 4 5 6 … 10 ›`     |
| 9      | 10          | 1          | true         | `‹ 1 … 6 7 8 9 10 ›`     |
| 10     | 10          | 1          | true         | `‹ 1 … 6 7 8 9 10 ›`     |
| 4      | 7           | 1          | true         | `‹ 1 2 3 4 5 6 7 ›`      |
| 5      | 10          | 0          | true         | `‹ 1 … 5 … 10 ›`         |
| 1      | 10          | 0          | true         | `‹ 1 2 3 … 10 ›`         |
| 5      | 10          | 2          | true         | `‹ 1 2 3 4 5 6 7 … 10 ›` |
| 5      | 10          | 1          | false        | `‹ … 4 5 6 … ›`          |
| 1      | 10          | 1          | false        | `‹ 1 2 3 4 … ›`          |
| 1      | 1           | 1          | true         | `‹ 1 ›`                  |
| 1      | 0           | 1          | true         | nothing                  |

Four rules decide it:

- **An ellipsis never stands for one page.** On page 1 of 10, page 2 is
  drawn rather than hidden behind "…", which would take the same room.
- **The strip keeps its width.** At the ends the run slides rather than
  shrinks, and each slot has a minimum width, so Next stays under the
  pointer while someone pages.
- **`boundaries: false` drops the first and last page but keeps the
  ellipses**, which still say there are more pages that way.
- **One page is still a strip**, `‹ 1 ›` with both ends disabled, so a
  filter that leaves one page does not move the layout. Below 1 page,
  nothing is drawn.

## Props

| Prop          | Type                     | Default        | What it does                                                         |
| ------------- | ------------------------ | -------------- | -------------------------------------------------------------------- |
| `pageCount`   | `number`                 | required       | How many pages there are. Below 1 the component draws nothing at all |
| `page`        | `number`                 | none           | The current page, counting from 1. Passing it means the app owns it  |
| `defaultPage` | `number`                 | `1`            | A starting page the control then owns. Passing both throws           |
| `onChange`    | `(page: number) => void` | none           | Fired on every move, in both forms                                   |
| `siblings`    | `number`                 | `1`            | Numbered buttons on each side of the current page                    |
| `boundaries`  | `boolean`                | `true`         | Whether the first and last page are always drawn                     |
| `label`       | `string`                 | `'Pagination'` | The landmark's accessible name                                       |
| `disabled`    | `boolean`                | `false`        | Turns off every control in the strip at once                         |
| `size`        | `ButtonSize`             | `'small'`      | `small`, `medium` or `large`, from the same scale as a button's      |

Every prop takes a plain value or an Observable of one. The layout props
on [the components overview](/components/) apply too, and the full list
is in the [API reference](/reference/api). `size` is read once, when
the strip is built; the rest are bound.

The current page uses the `filled` and `accent` button colours and the
rest use `plain` and `neutral`, so a theme that
[restyles its buttons](/components/restyling) restyles these too.

## Keyboard

| Key                | What it does                                                         |
| ------------------ | -------------------------------------------------------------------- |
| `Tab`, `Shift+Tab` | Moves to the next or previous control in the strip                   |
| `Enter`, `Space`   | Presses the control that has focus, which is the button's own keying |

Every control is its own tab stop, and the strip binds no keys of its
own, so the arrows stay free for the page around it, as on
[Toolbar](/components/toolbar). There is no Home or End: jumping from
page 5 to page 1 would redraw the strip without the button that had
focus, and the keyboard would be lost. Previous and Next survive every
jump, which is why they are disabled at the ends rather than removed.

## What a screen reader hears

| What               | Role         | Name                          | States                          |
| ------------------ | ------------ | ----------------------------- | ------------------------------- |
| The strip          | `navigation` | `label`, default `Pagination` | none                            |
| A numbered control | `button`     | `Page 4`                      | `current` on the current page   |
| Previous and next  | `button`     | `Previous page`, `Next page`  | disabled at that end of the set |
| The elision        | none         | none                          | not a control, not focusable    |

A numbered control is named "Page 4" while it draws "4", because a row
of bare numerals read aloud says nothing. The current page carries the
`current` state and stays focusable. The ellipsis is decoration: no
role, no name and no tab stop. Set `label` when a page has more than one
strip, so the landmark list can tell them apart.

## At a small width

With the default `siblings` of 1, the strip is at most nine slots, which
fits 340 pixels at the `small` size, as the example does. On a narrower
strip, set `siblings` to 0.

## When to use something else

- A set people scroll rather than name a place in, such as a feed:
  [LazyList](/components/lazy-list).
- A hundred thousand rows in one view: [DataTable](/components/data-table),
  which windows them, so paging is not needed.

## Next

[Dialog](/components/dialog) begins the Overlays: content drawn over the
application that the reader must answer.
