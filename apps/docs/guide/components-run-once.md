---
description: Why a Gesso component function runs once, and what that changes about where state and derived values go.
---

# Components run once

A component function is called once per instance. It is not called again
when its state changes, when its inputs change, or when the screen
repaints. What it returns is a tree of nodes that stays on screen, and
every value in that tree that changes is a cell bound into it.

<LiveExample id="runsonce" height="300" />

Press **Sell one of each** as often as you like. The counts and badges
change inside the three rows that are already there. No row is built
again.

<<< @/src/examples/RunsOnceExample.tsx#row

## Once per mount, or once per change

The body of `StockRow` runs when the row is mounted. A line outside a
`computed` runs once, so the number formatter above is made once. A line
inside a `computed` runs on every change to the cells it reads, so the
count is written again after each sale.

That split is the whole performance model, and you can see it in the
source, without a profiler.

A body runs again only when its component is mounted again: when the app
starts, when a list shows a row that is new, or when a route shows a
screen that was not there before. Everything else is a write into a node
that already exists.

## What this replaces

If you know React, the habits to unlearn are the ones that exist to
survive a re-render:

| The habit                                          | Why it is not here                                                                                  |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `useMemo` around an expensive derived value        | The body runs once, so the expression runs once. A value that follows other values is a `computed`. |
| `useCallback` for a stable handler                 | The closure is made once and attached to a node once. It is already stable.                         |
| A dependency array                                 | A `computed` follows exactly the cells it reads. Nothing is compared, so nothing can be left out.   |
| `key` to keep identity across a render             | Component identity is node identity. A key matters only in a list, which the next pages cover.      |
| Splitting a component to avoid re-rendering a peer | A peer is never rendered again. Split components for readability alone.                             |

The last row changes how you write a screen. In a framework that renders
again, the shape of the component tree is partly a performance decision.
Here it is not: a value written into one node touches that node.

## What a change costs

Running once is not free. What costs is the work that a change causes,
and that depends on the property it is bound to:

- **Content** (`text`, `image`): writes the property and repaints.
- **Layout** (`width`, `flexGrow`, `gap`): writes the property and runs
  layout again from the nearest node that can absorb the change.
- **Paint** (`backgroundColor`, `opacity`): writes the property and
  repaints, without layout.
- **Children** (a list): mounts the rows that are new and unmounts the
  rows that went. This is the one case where bodies run again.

So do not ask how often a screen renders. It renders once. Ask what a
change causes: a number in a label is cheap, and the same number in a
`width` is a layout pass.

## Reading `.value` in the body is a snapshot

Every input is a cell. Bind it, or a `computed` that reads it, and the
node follows every value it will have. Read `inputs.name.value` in the
body, and you get the value at that moment, once: when it changes later,
the screen stays as it was. If an input that a body read with `.value`
changes and nothing follows it, the framework warns once, and names the
component and the input.

## Next

[Cells and bindings](/guide/cells-and-bindings) is where state goes
instead, and how to choose between an input, an internal state and a
computed value. [The component context](/guide/component-context) lists
what a body can ask the framework for, such as a service or a hook that
runs on mount.
