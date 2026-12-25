---
description: Lay out rows, columns and boxes, place children with x and y, size them with typed lengths, and decide who grows.
---

# Layout basics

Gesso's layout uses CSS's model and most of CSS's names, so a box that
is 240 px wide in a browser is 240 px wide here. The engine is checked
against Chrome on <!-- proof:layout-cases -->280<!-- /proof --> generated
cases. The difference is
that the names are typed and there is no cascade: a property comes from
the element it is set on.

<LiveExample id="layout" height="280" />

Choose a value for `x` and `y`. `x` places the three cards along the
row, and `y` places them across it.

<<< @/src/examples/LayoutExample.tsx#row

## Three containers

| Element    | Lays children out                                    |
| ---------- | ---------------------------------------------------- |
| `<row>`    | Along the horizontal axis                            |
| `<column>` | Along the vertical axis                              |
| `<box>`    | Stacked on top of each other, aligned within the box |

`<box>` is also the plain rectangle: a background, a border and a size.

## `x` and `y` place everything

Two props do the work of `justify-content`, `align-items` and their
per-child overrides:

- **`x`** places children horizontally.
- **`y`** places children vertically.
- **`selfX`** and **`selfY`** let one child override its parent on that
  axis.

They are named for the screen, not for the axis, so they mean the same
thing on a row and on a column. On a `row`, `x` places along the main
axis (`start`, `center`, `end`, `space-between` and the rest), and `y`
places across it. On a `column`, they swap roles and keep their names.

**The cross axis defaults to `stretch`**, as in CSS. Stretch gives a
child the container's cross size _only when the child has not chosen
one_. The cards above have no `height`, so they fill the row. Give one a
`height` and it keeps that height under every value of `y`. This is the
most common surprise in the model.

## Lengths are values, not strings

A number is pixels. Anything else is a tagged value that you import:

```tsx
import { auto, percent } from 'gesso-core';

<box width={240} />              // 240 px
<box width={percent(50)} />      // half the parent's content box
<box width={percent(100, 32)} /> // the parent's content box plus 32, CSS's calc(100% + 32px)
<box width={auto} />             // sized by its content
```

There is no `"50%"`. A string where a length belongs throws at layout and
names the property, because parsing strings on every measure is slow.
The one exception is `'auto'`, which is the same as the `auto` constant.
A percentage resolves against the parent's definite content box, and
acts as `auto` when there is none.

## Space

`gap` goes between children, `padding` inside a container and `margin`
outside a child, all in pixels. `paddingX` and `paddingY` set one axis,
and the four sides set one edge. The most specific value wins:

```tsx
<row padding={8} paddingX={16} paddingLeft={0}>
```

That is nothing on the left, 16 on the right, and 8 at the top and
bottom. For one horizontal edge, prefer `paddingStart` and `paddingEnd`,
which follow the reading direction; see [right to
left](/layout/right-to-left). `margin` takes `auto`, which pushes one
child to the far end of a row.

The numbers belong in a theme, not in the markup: `theme.spacing` is a
scale, so a compact density shrinks every box at once. See [themes and
the environment](/appearance/themes-and-the-environment).

## Who grows

Sizing follows flexbox, including the parts people forget:

- `flexGrow` takes a share of the space left over, `flexShrink` gives
  back a share of the overflow, and `flex={1}` sets both.
- **A flex item does not shrink below its content.** Its automatic
  minimum is the smaller of its declared size and its min-content size,
  which is the longest word or the widest row. Set `minWidth` or
  `minHeight` to overrule it. Scroll containers and clipped text have no
  automatic minimum.
- Space that a clamped item cannot take goes to the others, and is not
  lost.

[Flex in full](/layout/flex) has the rest of the model.

## When a box is the wrong size

Ask the engine. Every runtime can explain any node's size: the rule that
fixed each axis, the constraints it was given, and the ancestor that a
change would be laid out from.

```ts
formatExplanation(runtime.explain(node));
// "shrank to 0 (flexShrink 1 …); its automatic minimum is 0:
//  a scroll container or clipped text has none"
```

[Asking the engine why](/layout/explain) shows how to read the answer.

## Next

[Inputs and outputs](/guide/inputs-and-outputs) starts the Essentials:
how a component takes values from its parent and sends events back. Or
[build a whole app](/guide/tutorial) with what you know now.
