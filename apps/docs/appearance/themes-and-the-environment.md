---
description: 'Provide a theme to part of the tree, give it a palette of your own, add token groups and environment keys, and know what a colour token resolves against.'
---

# Themes and the environment

A theme is one value that you provide at a node. Everything below that
node inherits it, and a colour such as `backgroundColor="surface"` is
looked up in it when the node is painted. Provide a theme at the root
for the whole application, or at any box to restyle only what is inside
that box.

<LiveExample id="themes" height="300" />

<<< @/src/examples/ThemesExample.tsx#provide

The column provides the palette that the control chooses, so both the
control and the product card change with it. The box around the class
card provides a palette of its own, and the nearest provider wins, so
that card stays green.

[Light and dark](/guide/appearance) is the common case of this: the
value provided is one of two themes, chosen by the shell's appearance.
This page is the general one.

## What a theme holds

A `UiTheme` from `gesso-core` holds scales, two axes and the units:

| Field        | What it is                                               |
| ------------ | -------------------------------------------------------- |
| `colors`     | The palette: the names that a colour prop accepts        |
| `typography` | The type scale, in named roles                           |
| `shapes`     | Corner radii by name, from `none` to `full`              |
| `shadows`    | Layered box shadows by name, from `none` to `extraLarge` |
| `spacing`    | Gaps and insets by name, from `none` to `huge`           |
| `density`    | `compact`, `comfortable` or `spacious`                   |
| `contrast`   | `standard` or `high`                                     |
| `units`      | What an inch and a `rem` are worth in pixels             |
| `extensions` | Optional: token groups of your own (see below)           |

`lightTheme` and `darkTheme` ship. `withDensity` and `withContrast` turn
a theme along its two axes; [Light and dark](/guide/appearance#density-and-contrast)
shows both.

## What a token resolves against

Five kinds of prop take a name that is looked up in the theme:

- **A colour prop** (`backgroundColor`, `borderColor`, `color`, a
  gradient stop, a shadow's colour) takes a palette name.
- **`borderRadius`** takes a step of the shape scale, such as
  `"medium"`.
- **`boxShadows`** takes a name of the shadow scale, such as `"large"`.
- **`gap`, the paddings and the margins** take a step of the spacing
  scale, such as `"medium"`.
- **`textStyle`** takes a role of the type scale, such as `"title"`.

The theme used is the nearest one above the node, including one that
the same node provides. Colours, radii and shadows are looked up when
the node is painted, spaces when it is laid out, and roles when the
tree's environment is built. That is why the
`ProductCard` names no colour and still looks right under each palette:

<<< @/src/examples/ThemesExample.tsx#card

A colour prop also accepts any CSS colour, so `"#a4532e"` and
`"rebeccapurple"` are legal. A name that is neither a palette name nor
a colour paints nothing, and the console warns once for each such
name. A radius name that the scale does not have draws square corners
and warns the same way. A spacing name that the scale does not have
takes no space and warns.

A size (`width`, `minHeight`, `left`) is a number, a percentage or
`auto`, and takes no name.

## Providing a theme

`theme` is a prop on every element. Two more props provide values to
the subtree in the same way:

| Prop        | What the subtree takes from it                                            |
| ----------- | ------------------------------------------------------------------------- |
| `theme`     | Every colour, radius and role name                                        |
| `textStyle` | The type of every text node that names no style of its own                |
| `color`     | The colour of text that names none, unless a nearer `textStyle` gives one |

Provide `textStyle` together with `theme`. A style holds a colour as well
as a font, and text that names no colour takes the colour of the nearest
style above it. If you provide only `theme`, one of two things happens:

- **With a `textStyle` further up**, the text keeps that style's colour,
  whatever the new palette says. A dark panel in a light application
  then has dark text on a dark background.
- **With none**, the text takes the new theme's `text`, in the default
  font and size.

In the example, `textStyle="body"` is a role name, so it is looked up in
the theme that the same element provides.

Nothing between the provider and the card passes the theme along. Any
value of a prop can be a cell, so the example's `computed` theme is
rebound when the choice changes.

### What a change costs

When the provided theme changes, the runtime walks the subtree and
marks the nodes whose inherited values changed, and the next frame
repaints them. A node that names a step of the spacing scale is laid
out again when the scale changed, and no other node is. No component function runs again and no node is built
again. The spec beside the example checks this: after the switch, the
product name is the same node, painted from the new palette.

The walk is skipped when the new theme equals the old one. Themes are
compared field by field, palette names, type roles, shape steps and
extensions included, so a value you added is compared too.

## A palette of your own

A palette is any object with the names of `UiColors`. Spread a shipped
palette first, so that every name you do not set still has a value,
then set your colours. Set the control tokens (`controlBackground`,
`controlAccent` and the others) from the same colours, because
`gesso-components` reads those tokens and takes no colour props.

<<< @/src/examples/ThemesExample.tsx#palette

The type scale gets the palette's ink in the same function, for the
reason in the previous section.

To add a name that the shipped palette does not have, declare it on
`UiColorExtensions`:

<<< @/src/examples/ThemesExample.tsx#declare

The value type is ignored; only the key counts. After the declaration,
every palette that carries `highlight` is checked as a colour,
`backgroundColor="highlight"` completes in the editor, and
`withContrast` raises it with the rest. Give each palette, light and
dark, its own value. A palette that leaves the name out paints nothing
for it and warns once.

`UiShapeExtensions` adds radius steps in the same way,
`UiSpacingExtensions` spacing steps, `UiShadowExtensions` shadows, and
`UiTypographyExtensions` adds type roles, which
[the type scale](/appearance/typography#roles-of-your-own) shows.

## Token groups of your own

An application has values that are neither colours nor type: the width
of a content column, the height of a toolbar. A module-level constant
cannot be changed by a provider. Declare a group with
`defineThemeExtension` instead, and it travels on the theme:

```ts
import { defineThemeExtension, lightTheme, themeExtension, withThemeExtension } from 'gesso-core';

export interface ShopMetrics {
  readonly columnWidth: number;
  readonly cartBarHeight: number;
}

export const shopMetrics = defineThemeExtension<ShopMetrics>({
  name: 'juniper.shopMetrics',
  defaults: { columnWidth: 640, cartBarHeight: 72 }
});

const roomyTheme = withThemeExtension(lightTheme, shopMetrics, { columnWidth: 760, cartBarHeight: 80 });
const metrics = themeExtension(roomyTheme, shopMetrics); // typed: metrics.cartBarHeight
```

Each group is keyed by a symbol, so two groups named `brand` in two
packages do not collide. Pass `equals` to `defineThemeExtension` when
the group holds nested objects, so that a change to it is noticed.

A component body runs once, before its node is in the tree, so it
cannot read the theme it will be under. Use `themeTokenCell` from
`gesso-framework`. It starts at the group's defaults, and its modifier
replaces them with the theme's values before the first frame:

```tsx
const tokens = themeTokenCell(shopMetrics);

<box modifiers={[tokens.modifier]} height={tokens.select(metrics => metrics.cartBarHeight)} />;
```

`select` takes one token and skips repeats, so a theme change that
moved only a colour does not rewrite the height. `gesso-components`
declares its own group, `controlTokens`, which
[Restyling the controls](/components/restyling) is about.

## Keys of your own

A value that is not part of a theme can travel down the tree with a key.
`createEnvironmentKey` makes one, the `provide` prop gives it a value
for a subtree, and `ctx.environment(key)` reads the nearest value, or
the default when nothing above provides one:

```tsx
import { createEnvironmentKey, provided } from 'gesso-core';
import type { ComponentContext, Inputs } from 'gesso-framework';

const Storefront = createEnvironmentKey<'retail' | 'wholesale'>({ name: 'juniper.storefront', defaultValue: 'retail' });

<box provide={[provided(Storefront, 'wholesale')]}>
  <PriceTag priceCents={3200} />
</box>;

function PriceTag(inputs: Inputs<{ priceCents: number }>, ctx: ComponentContext) {
  const storefront = ctx.environment(Storefront); // 'wholesale'
  // ...
}
```

The read happens once, when the body runs, so it gives a value and not
a stream. To provide something that changes, provide a cell and read
it in a `computed`.

Three keys that ship describe where the subtree is drawn:

| Key                              | Value                                                                     |
| -------------------------------- | ------------------------------------------------------------------------- |
| `UiEnvironmentKeys.pointer`      | `'fine'` or `'coarse'`; the `pointer` prop provides it                    |
| `UiEnvironmentKeys.viewportSize` | The surface's size, a source; see [Responsive layout](/layout/responsive) |
| `UiEnvironmentKeys.device`       | `{ os, formFactor }`, read from the platform unless provided              |

A render worker cannot tell an iPad from a Mac, so it reports `macos`.
Lay out by the space you have, not by the form factor.

## Next

[The type scale](/appearance/typography) is the next value a theme
carries: the roles that `textStyle` names, and how to change them.
