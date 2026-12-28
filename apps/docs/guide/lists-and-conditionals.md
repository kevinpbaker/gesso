---
description: Draw a list that changes, and a child that comes and goes, with Each and Show.
---

# Lists and conditionals

A component body runs once, so a list and a conditional are not control
flow in the body. They are values that change, bound into the tree like
any other. Two helpers cover them: `Each` for the rows of a list, and
`Show` for one child while a condition holds.

<LiveExample id="lists" height="280" />

Turn on **Low stock only**. The list narrows to four mugs, the rows that
stay keep their nodes, and a reorder button appears.

<<< @/src/examples/ListsExample.tsx#list

| What changes               | What to write                                    |
| -------------------------- | ------------------------------------------------ |
| The rows of a list         | `<Each of={rows} by="id">{row => ...}</Each>`    |
| Whether one child is there | `<Show when={condition}>{() => ...}</Show>`      |
| A value inside a row       | Bind it. Neither helper runs its function again. |

## `Each`: a keyed list

`of` is a cell, any Observable of an array, or a plain array. `by` says
what identifies a row: a field name, as `by="productId"` above, or a
function such as `by={row => row.id}`. The key goes on the element that
the row function returns, so a row component is written without one.

The key makes the list cheap and correct. A row keeps its node, its
component instance and its animation for as long as it is in the list.
A row inserted at the top moves nothing else, and a text field in a row
keeps the text that someone typed into it.

`Each` keeps the element it built for each key, and gives the same one
back while that row's value has not changed. A list that sends equal
data again draws nothing. A row whose value changed is built again on its
own.

Leave `by` out and rows are keyed by their position, which is almost
never what you want: a row inserted anywhere but the end moves every row
after it onto a different node. `Each` warns once when `by` is left out.

For a list so long that the rows out of view should not exist,
[virtualization](/layout/virtualization) has the same shape with a
`count` and an `index => child`.

### Keys in a plain `.map`

A list that never changes can be a plain array, `{items.map(item => ...)}`,
and it is flattened into the parent's children. So all the children of
one parent share one set of keys, including two lists side by side. Two
lists keyed by index both claim `0`, and the parent refuses to draw, with
`Duplicate key '0' in parent ...`. React keeps each array's keys apart,
and Gesso does not. Key each list apart, or give each list a column of
its own:

```tsx
<column>
  {mugs.map(mug => (
    <ProductRow key={`mug-${mug.id}`} product={mug} />
  ))}
  {bowls.map(bowl => (
    <ProductRow key={`bowl-${bowl.id}`} product={bowl} />
  ))}
</column>
```

A key is never a position. A list keyed by number, `key={mug.id}`, can
sit beside children with no key, and the child keyed `1` is not the
unkeyed child at index 1. A child with no key never takes the node of a
child with one.

## `Show`: one child while a condition holds

`when` is a cell, an Observable or a plain value, and anything truthy
shows the child. `otherwise` gives the other branch:

```tsx
<Show when={signedIn} otherwise={() => <Button label="Sign in" />}>
  {() => <AccountMenu />}
</Show>
```

The child is built once, on the first frame that shows it, and kept. A
condition that emits `true` again draws nothing new, and the node comes
back when the condition does. `Show` adds no wrapper, so layout sees the
child or nothing.

`{condition && <x />}` still works when the condition is a plain value
that is settled while the body runs, as the Low badge in each row above
is. `Show` is for a condition that changes afterwards.

## What does not run again

Neither helper runs its function again when data inside a row changes,
only when the list or the condition does. So a value that changes inside
a row is bound, not read once. [Cells and
bindings](/guide/cells-and-bindings#one-field-of-a-cell) shows `select`,
which makes a cell from one field of a row.

## Next

[Layout basics](/guide/layout-basics) places these rows: rows, columns,
alignment and who grows.
