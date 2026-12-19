---
description: 'Divider: draw a one pixel rule between related things, across or down, that a screen reader hears as a separator.'
---

# Divider

`Divider` draws a rule one pixel thick in the `border` colour, across
or down, between things that are related but distinct. Use it where a
gap alone does not show the boundary, and use a gap where it does.

<LiveExample id="divider" height="180" />

<<< @/src/examples/DividerExample.tsx#divider

The example has both kinds: a horizontal rule under the product's name,
and vertical rules between the facts in the row below.

## The props that matter

| Prop        | Type                | Default | What it does                                                |
| ----------- | ------------------- | ------- | ----------------------------------------------------------- |
| `direction` | `'row' \| 'column'` | `'row'` | `'row'` draws a horizontal rule, `'column'` a vertical one. |

The colour is the `border` token and the thickness is one pixel, so a
[theme](/appearance/themes-and-the-environment) changes every rule at
once. `direction` is read once, when the component is built. A rule
that turns with the layout is two rules, one shown at a time.

## How it finds its length

A rule grows along its parent's main axis and stretches across the
cross axis, so it does not need to know whether it sits in a row or a
column:

- A horizontal rule spans the width of a row or a column, whether the
  column stretches its children or aligns them to the start.
- A vertical rule takes the full height of its row, even a row that
  centres its children, as a [Toolbar](/components/toolbar) does.

The [shared layout props](/components/#layout-is-yours) are applied
after these, so they win. `width={50}` with `flexGrow={0}` is a short
rule, and a margin insets a rule from the edge of what it divides. A
rule also takes `rootModifiers`.

## Keyboard, focus and screen readers

- A rule is not a tab stop and binds no keys.
- It is a `separator` with no name, so a screen reader can use it as a
  boundary without reading anything out.
- It is not hit testable: a press on a rule goes through to whatever is
  behind it.

## At a small width

A horizontal rule shrinks with its parent. A vertical rule keeps its
one pixel, with the row's `gap` on each side of it. When a row of facts wraps onto several lines at a small
width, drop the vertical rules, because they no longer sit between
neighbours.

## When to use something else

- A boundary around a group of things: [Card](/components/card).
- A rule the reader can drag to resize the two sides:
  [SplitPane](/components/split-pane).

## Next

[Accordion](/components/accordion) is the next layout component: a
stack of sections that the reader opens and closes.
