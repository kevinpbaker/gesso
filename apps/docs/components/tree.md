---
description: 'Show nested data with Tree: branches that open and close, one chosen row, the arrow keys ARIA specifies, and only the open rows mounted.'
---

# Tree

`Tree` shows data that nests: products in categories, files in folders,
headings in an outline. It draws the open part of the model as rows,
keeps one chosen row, and mounts only the rows in view, so a tree of a
hundred thousand nodes with three branches open costs only those rows.

<LiveExample id="tree" height="340" />

<<< @/src/examples/TreeExample.tsx#tree

Press a category to open it, and again to close it. Click the tree and
use the arrows: Right opens a closed branch and steps into an open one,
Left closes an open branch and steps out of a leaf. Expand all and
Collapse all write the same open set that a press writes.

## The model and the rows

Each `TreeNode` has a `key`, a `label` and, for a branch, `children`.
The key is the node's identity: the open set and the selection hold
keys, so a key must be unique across the whole tree, not only among its
siblings.

The model is nested and the rows are not. The open part is flattened
into a list, because only a list can be windowed, and each row keeps
the `level` that the flattening took out. The indent a row is drawn at
and the `level` it announces come from the same number.

## Open branches and the chosen row

Each of the two values is owned separately. Pass `expanded` with
`onExpandedChange` to own the open set, as the example does, or
`defaultExpanded` to let the tree own it. Passing both throws an error
that names the component, and the same is true of `selectedKey` and
`defaultSelectedKey`.

`onExpandedChange` is called with the whole new set, not the one branch
that changed, so writing it back is an assignment. That is why Expand
all and Collapse all are one line each.

The chosen row is a key, so opening or closing a branch above it does
not move the selection. A chosen key whose row is collapsed away stays
chosen but is not drawn, and the next arrow key starts again from the
first row. Choosing a row from outside does not scroll the tree; pass
`revealKey` for that.

## Children fetched when a branch opens

To read a folder only when it opens, give its node `branch: true` and
no `children`, listen to `onExpandedChange`, and put the children in the
model when they arrive. The branch opens at once, empty, and fills in
when `nodes` changes:

```tsx
<Tree
  nodes={nodes} // a folder not read yet is { key, label, branch: true }
  expanded={expanded}
  onExpandedChange={next => {
    expanded.value = next;
    for (const key of next) if (!listed.has(key)) files.send.list(key);
  }}
/>
```

## Props

| Prop                 | Type                                           | Default  | What it does                                                                                                                                      |
| -------------------- | ---------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nodes`              | `readonly TreeNode[]`                          | required | The model, nested. Bound, so a new array is a new tree.                                                                                           |
| `expanded`           | `readonly string[]`                            | none     | The open branches, by key, when the application owns them. Supplying it makes the tree controlled.                                                |
| `defaultExpanded`    | `readonly string[]`                            | none     | The branches to start open, for a tree that owns its own set. Supplying both throws.                                                              |
| `onExpandedChange`   | `(expanded: readonly string[]) => void`        | none     | Called with the whole new set whenever a branch opens or closes.                                                                                  |
| `selectedKey`        | `string \| null`                               | none     | The chosen row, by key. Supplying it makes the selection controlled.                                                                              |
| `defaultSelectedKey` | `string \| null`                               | none     | The row to start on. `null`, meaning nothing chosen, when neither prop is given.                                                                  |
| `onSelect`           | `(key: string \| null) => void`                | none     | Called with the key of the row a press or a key chose.                                                                                            |
| `onActivate`         | `(key: string) => void`                        | none     | Called on Enter or Space with the chosen row's key, and on a double click with that row's.                                                        |
| `revealKey`          | `{ key: string } \| null`                      | none     | Scrolls that row into view once it is a row, even while its branches are still opening. A new object asks again.                                  |
| `onContextMenu`      | `(key, at?) => void`                           | none     | A row's menu asked for: a right click, which chooses the row, or the menu key or Shift+F10.                                                       |
| `decoration`         | `(node) => Observable<TreeDecoration \| null>` | none     | A row's label colour, a short badge at its end, and a `description` that says what they mean.                                                     |
| `rowHeight`          | `number`                                       | `24`     | The height the window expects of a row it has not measured yet.                                                                                   |
| `label`              | `string`                                       | `'Tree'` | The tree's accessible name.                                                                                                                       |
| `leading`            | `(node, open: Observable<boolean>) => UiChild` | none     | Drawn between a row's arrow and its label, such as a file's icon, open or shut with its folder. Only drawn: the label is still what is announced. |
| `flush`              | `boolean`                                      | `false`  | Drawn as part of the surface it sits in: no border, no background, square corners, as a sidebar's file tree. Read once.                           |
| `ref`                | `UiNodeRef`                                    | none     | Receives the node that is the tree, for focusing it or reading where it is scrolled to.                                                           |

Every prop takes a plain value or an Observable of one. The layout props
on [the components overview](/components/) apply too, and the full list
is in the [API reference](/reference/api). `nodes`, `expanded` and
`selectedKey` are bound.

### `TreeNode`

| Field      | Type                  | Default  | What it does                                                                                                                                                     |
| ---------- | --------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`      | `string`              | required | The node's identity: what the open set holds, what the selection holds, and what a row keeps its node by. Unique across the whole tree, not only among siblings. |
| `label`    | `string`              | required | The row's text, and its accessible name.                                                                                                                         |
| `children` | `readonly TreeNode[]` | none     | Makes the node a branch. An absent or empty array is a leaf, and a leaf has no arrow, unless `branch` says otherwise.                                            |
| `branch`   | `boolean`             | `false`  | Makes the node a branch without children: an empty folder, or one whose children are fetched when it opens. It has an arrow and says whether it is open.         |
| `disabled` | `boolean`             | `false`  | Marks the row and everything in it unavailable: it takes no press, and it is announced as disabled rather than hidden.                                           |

## Keyboard

The tree is one tab stop. Focus stays on the tree, and the chosen row is
shown by its selection colour and scrolled into view.

| Key          | What it does                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------- |
| Down         | The next row in the open list                                                                  |
| Up           | The previous row                                                                               |
| Right        | Opens a closed branch; on an open branch, steps to its first child, and an empty one stays put |
| Left         | Closes an open branch; on a leaf, steps to its parent                                          |
| Home         | The first row                                                                                  |
| End          | The last row of the open list                                                                  |
| Page Down    | Ten rows on                                                                                    |
| Page Up      | Ten rows back                                                                                  |
| Enter, Space | Calls `onActivate` with the chosen row's key                                                   |

Right and Left are ARIA's tree keys. Every key stops at the ends rather
than wrapping, and steps over a disabled row. Keys the tree does not
use, Tab among them, go on to the application.

## What a screen reader hears

| What          | Value                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------ |
| Role          | `tree`, on the node that takes focus and scrolls                                           |
| Name          | `label`                                                                                    |
| Row           | `role="treeitem"`, named by the node's `label`                                             |
| Depth         | `level`, counting from 1 at the roots                                                      |
| Position      | `posInSet` among its siblings, with `setSize` the number of those siblings                 |
| Branch states | `expanded` while open, `collapsed` while closed. A leaf carries neither                    |
| Chosen row    | the `selected` state                                                                       |
| Unavailable   | `disabled` on the record of a node marked `disabled`, and inherited by everything under it |

`posInSet` is the row's place among its siblings, as ARIA means it: the
second of two products in a category is 2 of 2, however far down the
list it is drawn. A state change, such as a branch opened from
elsewhere, reaches assistive technology without a re-render.

## At a small width, and the limits

A long label is cut with an ellipsis at the tree's edge, and the indent
stays, so the tree fits 340 pixels at the depths most models have.

The tree chooses one row at a time. A disabled row is announced as
unavailable but not drawn differently, so give it a look of your own
with `decoration` if it should look unavailable.

## When to use something else

- Flat rows with columns to sort: [DataTable](/components/data-table).
- Flat rows of one kind: [LazyList](/components/lazy-list).
- An application's destinations, grouped: [NavigationRail](/components/navigation-rail).

## Next

[LazyList](/components/lazy-list) is the flat sibling: one column of
rows, windowed the same way.
