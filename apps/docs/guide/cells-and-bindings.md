---
description: Choose between an input, an internal state and a computed value, and bind each one into the tree.
---

# Cells and bindings

A cell is a value that a component holds and a binding reads. There are
three kinds, and choosing between them is most of what writing a Gesso
component is.

| Where the value comes from | What to use                 | What it is                                      |
| -------------------------- | --------------------------- | ----------------------------------------------- |
| The parent                 | `input(inputs.x, fallback)` | An input cell that the host keeps feeding       |
| This component             | `internalState(value)`      | A cell that only this component writes          |
| Other cells                | `computed(() => ...)`       | A cell that is a function of the cells it reads |

<LiveExample id="cells" height="300" />

Each line keeps its own quantity. The currency comes from the parent and
changes both lines. The total is neither: it is one expression over the
other two.

<<< @/src/examples/CellsExample.tsx#line

## `input`: a value from the parent

Inputs arrive as cells, not as values. That is what lets the body run
once and still follow its parent. `inputs.currency` is an `InputCell`,
and `input(inputs.currency, 'USD')` reads it with a default.

A parent can pass a plain value or an Observable, and the child cannot
tell the difference. The example passes its `currency` cell straight
down: to `OrderLine` it is an input that changes.

An optional input that the parent did not pass is a live cell that holds
`undefined`. Bound straight to a property, it draws as if the property
was never set, so give it a default with `input`.

## `internalState`: what the component owns

Use it for what starts here and ends with the component: an open flag,
the active tab, the quantity above.

```ts
const quantity = internalState(1);
quantity.value++; // marks exactly the bindings that read it
```

Reading `.value` is synchronous, and writing it is a notification.
Several writes in one handler mark their nodes, and the next frame draws
the result once.

The name says where the value comes from. Data that survives a reload,
or that another screen needs, is application state: it belongs in a
service or on a channel, as [State and services](/guide/state-and-services)
shows.

## `computed`: a value made from other cells

```ts
const total = computed(() => money(quantity.value * product.priceCents, currency.value));
```

Write the value as the expression it is, and read each cell with
`.value`. `computed` notes which cells the function read and follows
those. When one changes, the function runs again, and if the result is
different, every binding of `total` is written. A branch that reads a
different cell next time follows that cell instead.

Nothing copies `total` into a second state, so it cannot be stale. A
`useMemo`, or a `useEffect` that writes into state, is a `computed` here.
Pass `{ equal: 'structural' }` when the function builds an object, so
that an equal new object does not count as a change.

The rule: **if you can write the value as an expression over other
cells, it is a `computed`, not a state.**

## Streams bind the same way

Every cell is an RxJS `Observable`, and every prop accepts one, so a
stream binds as a cell does: `text={stream}`. A stream has no `.value`,
so `computed` gives its function a `read` for one:

```ts
const late = computed(read => read(clock) > deadline);
```

`read` gives the stream's latest value and follows it. Keep `pipe` for
what RxJS is good at, such as debouncing and retrying. `derive([a, b], fn)`
is deprecated: write a `computed`.

## One field of a cell

`select` makes a cell from one field, or one projection, of another:

```ts
const name = select(inputs.product, 'name');
const words = select(inputs.product, product => product.name.split(' '));
```

It compares the result by structure, so a projection that builds an
equal array does not write every binding again.

## What a binding costs

A binding is attached to one property of one node. When it emits, that
property is written and the node is marked. [Components run
once](/guide/components-run-once#what-a-change-costs) lists what each
kind of property then costs.

Ten nodes bound to one cell are ten writes from one emission, with no
list to render again and no diff. That is why the two order lines share
one currency cell without the parent knowing how many lines there are.
For thousands of cells, see [Cells at scale](/guide/cells-at-scale). For
values that a prototype's screens share, see [State for
prototypes](/guide/prototype-state).

## Next

[Lists and conditionals](/guide/lists-and-conditionals) binds a list of
rows and a child that comes and goes, with the same cells.
