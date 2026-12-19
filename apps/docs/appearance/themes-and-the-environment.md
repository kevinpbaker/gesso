---
description: 'A theme is one value in the environment: what it holds, what a colour token resolves against, and how an application provides a palette of its own.'
---

# Themes and the environment

A theme in Gesso is not a stylesheet and not a global. It is one value
provided at a node, inherited by everything below that node, and
resolved at paint time. So a colour written as `backgroundColor="surface"`
has no fixed meaning: it means whatever the nearest theme above that
node says it means.

[Light and dark](/guide/appearance) is the smallest case of this, where
the value provided is one of the two themes that ship. This page is the
general one: what a theme holds, and how an application provides its
own.

<LiveExample id="themes" height="300" />

Both cards are the same component, and neither names a colour. The left
one takes the palette the column above it provides, so the button
changes it. The right one provides a palette for itself, so the button
does not reach it.

The example provides palettes of its own, so unlike every other canvas
on this site it does not follow the page's appearance toggle. That is
the same rule at work: the nearest provider wins, and here the nearest
one is inside the example.

## What a `UiTheme` holds

Five scales, two axes and the units, and they are independent of each other:

| Field        | What it is                                                   |
| ------------ | ------------------------------------------------------------ |
| `colors`     | The palette: the names a colour prop may be written as       |
| `typography` | The type scale, in named roles                               |
| `shapes`     | Corner radii by name, from `none` to `full`                  |
| `shadows`    | Layered box shadows by name, from `none` to `extraLarge`     |
| `spacing`    | Gaps and insets by name, from `none` to `huge`               |
| `density`    | `compact`, `comfortable` or `spacious`: how tightly it packs |
| `contrast`   | `standard` or `high`: how far a mark sits from its ground    |
| `units`      | What an inch and a rem are worth in pixels                   |

There is also an optional `extensions`, which is where an application's
own token groups live; the last section of this page is about those.

`colors` and `shapes` are the two with a lookup behind them. A colour
prop accepts a palette name, and `borderRadius` accepts a name in the
shape scale; either is resolved against the theme the node inherits, so
nothing in a component has to hold a colour or a radius.

```tsx
<box backgroundColor="surface" borderRadius="medium" />
```

Both names are resolved at paint, which is why a radius can be one at
all: `borderRadius` affects paint and nothing else, so the lookup
happens where the theme is already being consulted for every colour. A
box that names a number never reaches the lookup.

A name the scale does not carry draws square. That is a theme missing a
step rather than a typo: a misspelling does not compile, because the
names are a closed union.

A colour name can't be held to a union. A colour prop takes any colour
string as well, and a theme may add tokens of its own, so a misspelt
token and a custom one look alike until the lookup fails. When one does,
nothing is painted and the console says so, once for each name.

`shadows` and `spacing` are read from the theme and passed as values
instead: `boxShadows` takes the array, and a padding takes a number.
A floating panel says `boxShadows={theme.shadows.large}`; each entry is
a CSS `box-shadow` (offset, blur, spread, colour, and `inset`), painted
by both renderers with the first entry on top. A shadow's colour may be
a palette name, `boxShadow(0, 4, 8, 0, 'shadow')`, resolved against the
theme the element is under as any other colour is.
A screen written from the scale says `paddingX={theme.spacing.large}`
rather than `paddingX={16}`, and gets the density axis for free. There
is no by-name resolution for a length, because a length is read in the
layout pass and a radius is not.

`typography` is the subject of [the type scale](/appearance/typography),
and it matters here for one reason: a theme's palette is not what
colours your text. Text that names no colour takes it from the
`textStyle` in the environment, which is why a root provides both.

## The two axes

`density` and `contrast` are axes rather than second themes, because an
application that has chosen its colours should not have to choose them
twice.

`withDensity(theme, 'compact')` returns the same theme with its spacing
scale at three quarters, and records which way it has been turned so
that asking again does not shrink it twice. Nothing else moves: a
smaller gap between two rows is a density choice, and a smaller word is
a typography one.

`withContrast(theme, 'high')` returns the same theme with every
foreground pushed away from the surface it is drawn on until it clears
a 7:1 ratio. A control's own text is measured against the control
rather than against the page, the grounds are left where they were, and
a name a custom palette added is raised too, unless it is a ground of
its own: a code editor's selection or a diff's filled lines, named in
`surfaces`, are left as the stock grounds are, so what is drawn on them
can still be read. There is no way back: the
raising loses what the palette was, so keep the standard theme and
derive the high one from it, which is what an application following the
operating system's setting does anyway.

```ts
const theme = computed(() => {
  const base = scheme.value === 'dark' ? appDarkTheme : appLightTheme;
  return wantsContrast.value ? withContrast(base, 'high') : base;
});

// A palette with grounds of its own says which they are.
const editorHigh = withContrast(editorTheme, 'high', { surfaces: ['editorSelection', 'diffInsertedLine'] });
```

## What a colour token resolves against

The palette of the nearest theme above the node, at the moment the node
is painted. Every prop that takes a colour accepts a name:
`backgroundColor`, `borderColor`, `color` on text, the colours a
modifier paints for a hovered or pressed state, the stops of a
gradient, and each shadow in `boxShadows`.

The names in the shipped palette, in the four groups they fall into:

- **The surface and its content.** `background`, `surface`, `primary`,
  `secondary`, `text`, `textMuted`, `border`, `shadow`, `placeholder`
  (what stands in for content that hasn't arrived) and `scrim` (what a
  modal dialog dims the page behind it with, a colour with alpha).
- **Controls**, named for the role a control plays rather than for a
  widget, so one set serves the checkbox, the switch, the radio, the
  slider and the fields: `controlBackground`,
  `controlBackgroundHovered`, `controlBackgroundPressed`,
  `controlBorder`, `controlForeground`, `controlForegroundDisabled`,
  `controlAccent`, `danger`, `focusRing`.
- **Selection**, for a row that is chosen rather than operated:
  `selectionBackground`, `selectionForeground`.
- **Tooltips**: `tooltipBackground`, `tooltipForeground`. Dark in both
  stock palettes, as a platform's tooltips are.

The `UiColors` interface in `gesso-core` is the source of truth for
that list, and `lightTheme` and `darkTheme` show what each name is set
to.

A name that is not in the palette is not an error. The value falls
through to the CSS colour parser, so `'#1f6feb'` and `'rebeccapurple'`
are legal in the same prop, and a misspelt token is simply a colour
that does not parse: the node paints no background rather than
complaining. Worth knowing when a card comes out transparent.

## Units

Every length Gesso lays out is a logical pixel, the CSS pixel. A theme's
`units` say what the units a designer thinks in are worth in those
pixels: `pixelsPerInch`, 96 as in CSS, from which a point (1/72 in) and
a millimetre (1/25.4 in) follow, and `rootFontSize`, 16 as a browser's
default, which is one `rem`. `lengths` turns them into conversions:

```tsx
const { rem, pt, mm } = lengths(theme.units);

<box padding={rem(1)} gap={mm(4)}>
  <text text="Invoice" fontSize={pt(18)} />
</box>;
```

The conversions return numbers, so the element above is given 16, 15.1
and 24 and never knows they were anything else. That is deliberate: a
length is read in the layout pass, which caches what it reads per node,
and a unit resolved against whatever theme a node happened to be under
would change under that cache. A resolved number cannot. The cost is
that changing a theme's units moves what is written with them the next
time it is written, a reload or a component that reads the theme again,
not a screen already drawn.

A theme that wants its scales to follow its units writes them from the
units it is about to carry:

```ts
const units = { pixelsPerInch: 96, rootFontSize: 16 };
const { rem, pt } = lengths(units);

export const theme: UiTheme = {
  ...lightTheme,
  units,
  spacing: { ...lightTheme.spacing, small: rem(0.5), large: rem(1) },
  typography: { ...lightTheme.typography, body: { ...lightTheme.typography.body, fontSize: pt(10.5) } }
};
```

The stock themes carry the default units, and their scales are the
pixel values those units give; changing the units on a copy of one does
not rescale it. The conversions are unrounded, because a size in points
is often meant to be a fraction of a pixel; round where a half pixel
would put every box inside on one too.

## Providing one, and scoping it

`theme` is a prop on every element, and so are `textStyle` and
`contentColor`. Setting one provides that value to the node itself and
to everything below it:

<<< @/src/examples/ThemesExample.tsx#provide

Two things follow from the environment being a chain rather than a
global. The provider resolves against its own value, which is why the
column's `backgroundColor="background"` is the chosen palette's
background and not the page's. And the nearest provider wins, so a box
that provides a theme restyles its subtree and nothing else, which is
what puts two palettes on screen side by side above.

Nothing in between has to pass the theme along. The card is an ordinary
component that names tokens:

<<< @/src/examples/ThemesExample.tsx#card

## A palette of your own

`UiColors` is an interface, so a palette is any object with those
names, and a token is looked up on whatever palette the node inherits
rather than on a fixed list. That means an application may add names of
its own and write them in a prop exactly like the shipped ones:

<<< @/src/examples/ThemesExample.tsx#palette

Spreading a shipped palette first is the honest way to start: the shape
stays complete, and the tokens you have not thought about yet are still
answered. Deriving the control tokens from the same few colours is what
makes `gesso-components` follow the palette, since those components
read the control tokens instead of taking colour props.

An application that wants light and dark of its own builds two of these
and maps the shell's appearance onto them, exactly as
[light and dark](/guide/appearance) shows for the shipped pair.

A name added this way resolves, but nothing types it: a colour prop
takes any string, because hex and CSS colour names are legal there, so
`color="accentSfot"` compiles and paints nothing. Declare the names and
they type wherever a palette name does:

```ts
declare module 'gesso-core' {
  interface UiColorExtensions {
    readonly success: unknown;
    readonly toastError: unknown;
  }
}

export const light: UiTheme = {
  ...lightTheme,
  colors: { ...lightColors, success: rgb8(99, 213, 143), toastError: rgb8(242, 136, 114) }
};

export const dark: UiTheme = {
  ...darkTheme,
  colors: { ...darkColors, success: rgb8(52, 168, 98), toastError: rgb8(160, 70, 52) }
};
```

The value type is not used, only the key, because what a palette
carries is always a `UiColor`. After that each palette's value for the
name is checked as a colour, `color="toastError"` completes in every
colour prop, and `themeColor(node, 'toastError')` and a
`UiThemeColorName` accept it. Each palette carries its own value, so a
name follows light and dark as `primary` does, and `withContrast`
raises it with the rest. The names are optional in `UiTheme['colors']`,
so the shipped palettes stay palettes: a theme that leaves one out
paints nothing for it and warns once, as it does for any name it lacks.

`UiShapes` works the same way, and for the same reason: seven steps
cover a document and not an application. A theme may carry radii of its
own, and declaring them is what makes them type:

```ts
declare module 'gesso-core' {
  interface UiShapeExtensions {
    readonly control: unknown;
  }
}
```

The value type is not used, only the key, because what the theme
carries is always a number. After that `borderRadius="control"` is
legal, `borderRadius="contorl"` is a compile error, and
`shapes: { ...lightTheme.shapes, control: 10 }` types without a cast.
It is the same mechanism as `UiColorExtensions` above and
`UiTypographyExtensions`, which
[the type scale](/appearance/typography) covers for roles.

## What changing it costs

Providing a new theme writes a property. The runtime rebuilds the
environment for that node and walks its subtree, marking the nodes
whose inherited values may have changed, and the next frame repaints
them. No component function runs again and no node is rebuilt, which is
the same property the appearance toggle relies on and what makes a
large screen restyle in one frame.

The walk is skipped where the value did not really change, and the
comparison is worth knowing:

- **The palette is compared over its keys**, so a palette that adds
  names has those names compared too.
- **The type scale is compared over its keys too**, so a role an
  application added to the scale invalidates the subtree that reads it
  exactly as a shipped role does.
- **The shape scale is compared over its keys as well**, for the same
  reason, so a step added through `UiShapeExtensions` repaints what
  names it.
- **The spacing scale, the density and the contrast** are compared, so
  turning either axis is a change of theme.
- **The units** are compared, so a theme at another pixels-per-inch or
  root font size is a change of theme for whatever reads them.
- **Each extension is compared with the comparison it declared**, which
  is the reason a token group of your own needs no edit here.

## Token groups of your own

A palette name and a type role cover colour and text. An application
always has more than that: Tidepool has the width its content column is
held to and the height of its now-playing bar, and both used to be
module level constants, which is a theme no provider can change and no
appearance toggle can reach.

`defineThemeExtension` turns such a module into part of the theme:

```ts
export interface TidepoolMetrics {
  readonly columnWidth: number;
  readonly barHeight: number;
}

export const tidepoolMetrics = defineThemeExtension<TidepoolMetrics>({
  name: 'tidepool.metrics',
  defaults: { columnWidth: 600, barHeight: 88 }
});

const theme = withThemeExtension(lightTheme, tidepoolMetrics, {
  columnWidth: 600,
  barHeight: 88
});
```

Reading one is a property access on the object you declared, so an
editor completes the token names and `metrics.barHieght` is a compile
error:

```ts
const metrics = themeExtension(theme, tidepoolMetrics);
<box height={metrics.barHeight} />;
```

Nothing about `UiTheme` or `themesEqual` changes to add a group. The
values ride in a map keyed by the symbol `defineThemeExtension` minted,
so two groups called `brand` in two packages do not collide, and each
is compared with the comparison it declared, which is what makes a
change to one invalidate the subtree that reads it.

A component library may declare one too. It is how a component that
needs a token the shared vocabulary does not have gets one without
adding a colour prop and forking the theme at every call site.
`gesso-components` declares `controlTokens`, which is what
[restyling the controls](/components/restyling) is written against.

### Reading a group from inside a component

`themeExtension(theme, group)` above reads a theme you are holding. A
component is not holding one: its body runs once, before its node is in
a tree, so there is no environment to read and anything it computes
from the theme is frozen at the defaults.

`themeTokenCell` is the way in. It is the shape `ctx.bounds()` already
has, a cell plus the modifier that fills it:

```tsx
const tokens = themeTokenCell(tidepoolMetrics);

<box modifiers={[tokens.modifier]} height={tokens.select(m => m.barHeight)} />;
```

The cell starts at the group's declared defaults and the modifier
replaces them at attach, before the first frame is drawn, so nothing
flickers through a default it was never going to keep. Bind with
`select` rather than off the cell directly: the cell publishes the
whole group, and `select` projects one token and drops a repeat, so a
theme change that moved a colour does not rewrite every padding on the
element.

Because the cell is an ordinary Observable it reaches a child, which is
the case a modifier writing properties on its own node cannot serve. A
control is usually a box with something inside it, and its label names
a text style, whose colour is nearer than one the box would cascade, so
a button's label binds its own colour to the same cell its box binds
its padding to.

## The rest of the environment

Four values travel this way:

| Prop           | Inherited by                                                        |
| -------------- | ------------------------------------------------------------------- |
| `theme`        | Every colour token, in every descendant                             |
| `textStyle`    | The eight inherited text properties, when a node names none         |
| `color`        | Text that names no colour, unless a nearer `textStyle` provides one |
| `contentColor` | Provided and inherited, and carried into an overlay's content       |

`color` is a prop on every element and a provider as well: text below
it that names no colour of its own takes it, the way CSS's `color`
cascades. A `textStyle` carries a colour too, and the nearer of the
two wins, so a role named below a `color` brings its own ink. A token
travels as a name and is resolved where the text is painted, so
`<box theme={darkTheme} color="text">` colours its text with the dark
palette, and a card inside it that provides another theme repaints
its text in that theme's.

`contentColor` is the honest gap in that table: it is provided,
inherited and re-provided onto overlay content, and no element that
ships resolves a colour from it today.

A key of your own travels the same way. `createEnvironmentKey` makes
one, `provide` on any element gives it a value for everything under
that element, and a component reads the nearest one with
`ctx.environment(key)`, or the key's default when nothing above
provides it:

```tsx
const Place = createEnvironmentKey<string>({ name: 'app.place', defaultValue: 'page' });

<box provide={[provided(Place, 'preview')]}>
  <Card />
</box>;

function Card(_inputs: unknown, ctx: ComponentContext) {
  const place = ctx.environment(Place); // 'preview'
}
```

It is read as the body runs, from where the component is placed, so it
is a value and not a stream. A value that changes is provided as a
source to follow, such as a cell, which is also what keeps it from
rebuilding the environment of the subtree each time it changes.

Three keys that ship describe where the subtree is drawn rather than
how it looks. `UiEnvironmentKeys.pointer` is what the person points
with, `'fine'` or `'coarse'`, and is what `withPointer` turns a theme
for. `UiEnvironmentKeys.viewportSize` is the size of the surface, a
source the runtime provides at its root (see
[Responsive layout](../layout/responsive.md)). `UiEnvironmentKeys.device`
is the device, a `UiDevice` with an `os` (`'ios'`, `'android'`,
`'macos'`, `'windows'`, `'linux'` or `'other'`) and a `formFactor`
(`'phone'`, `'tablet'` or `'desktop'`):

```tsx
function InstallHint(_inputs: unknown, ctx: ComponentContext) {
  const { os } = ctx.environment(UiEnvironmentKeys.device);
  return <text>{os === 'ios' ? 'Tap Share, then Add to Home Screen' : 'Open the menu, then Install'}</text>;
}

// A phone frame in a design tool says what it stands for:
<box pointer="coarse" provide={[provided(UiEnvironmentKeys.device, { os: 'ios', formFactor: 'phone' })]}>
  <InstallHint />
</box>;
```

With nothing provided, the device is read from the platform the code
runs on: the user agent in a browser or a worker, and the operating
system under Node. An iPad's browser calls itself a Mac, and only its
touch points tell the two apart; a worker cannot read them, so an iPad
read from a render worker reports `macos`. A host that knows better
provides the device. Lay out by the room (`Responsive`,
`viewportSize`), not by the form factor: a tablet in split view is a
phone's width wide.

Motion is deliberately not here. Durations, easings and springs are
named the way colours are, but they are not a field on `UiTheme`,
because a theme value is resolved per node and an animation drives a
cell, which has no node.

## What this page was checked against

The spec beside the example mounts it with `gesso-testing`, which
needs no browser, and asserts the theme each node inherits and the
colours the renderer would resolve from it, before and after the swap.
The canvas itself was watched in Chrome on the Canvas2D renderer: the
swap repaints the left card and the ground behind it while the right
card holds its own palette. Nothing here was checked on WebGPU or on
another browser engine, and the shipped palettes have not been reviewed
for contrast ratios. They are a starting point, not an accessibility
guarantee.
