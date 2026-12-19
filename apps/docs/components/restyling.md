---
description: 'Restyling the library: the control token group on the theme, what it holds, how a provider changes it, and why no component takes a colour prop.'
---

# Restyling the controls

No component in `gesso-components` takes a colour prop, a padding prop
or a radius prop. Restyling one is a theme, and it always reaches every
control of that kind at once rather than the one call site you happened
to be editing.

<LiveExample id="restyling" height="460" />

<<< @/src/examples/RestylingExample.tsx#restyle

Choose Square, then Round: the text field, the number field, the
checkbox and the button all change their corners together. None of
them is named in the theme, and each keeps its value. The looks are
three themes built from one function:

<<< @/src/examples/RestylingExample.tsx#looks

There are three layers to restyling, and most of the time you only need
the first.

## 1. The palette

Every control names palette tokens rather than colours:
`controlBackground` for a field's ground, `controlAccent` for a ticked
box, `danger` for an invalid border, `selectionBackground` for a chosen
row. They are resolved at paint against the theme the control is under,
so a palette of your own restyles the whole library and does it in both
appearances:

```ts
import { lightTheme, rgb8 } from 'gesso-core';

const colors = { ...lightTheme.colors, controlAccent: rgb8(190, 154, 110), controlBorder: rgb8(227, 221, 210) };
const theme = { ...lightTheme, colors };
```

[A palette of your own](/appearance/themes-and-the-environment) is the
full account. Nothing below is needed to change a colour.

## 2. The shape scale

`borderRadius` takes a name in `theme.shapes`, so a box of your own
rounds with the theme. The library's own radii are not on that scale
though, for the reason the next section gives.

## 3. The control token group

What a palette cannot say is a metric, a mapping or an interaction: how
much padding a button has, _which_ palette token its tonal variant
uses, how far a filled one dims under the pointer. Those are one group
on the theme, declared by the library:

```ts
import { controlTokens } from 'gesso-components';

const theme = withThemeExtension(lightTheme, controlTokens, {
  ...controlTokens.defaults,
  radius: { ...controlTokens.defaults.radius, field: 0, sheet: 4 }
});
```

Spreading `controlTokens.defaults` first is the honest way to start:
the group stays complete, and the tokens you have not thought about yet
still answer. Then provide it like any other theme:

```tsx
<box theme={theme}>
  <TextInput label="Name" />
</box>
```

Every field under that provider is square. You did not name `TextInput`,
`NumberInput` or `Select`, and you do not have to know which of them
exist.

### What the group holds

| Token                   | What it is                                                  |
| ----------------------- | ----------------------------------------------------------- |
| `radius.field`          | A text field, a number field, an inspector's unit field     |
| `radius.checkbox`       | A checkbox's box, and the row it sits in                    |
| `radius.scroller`       | A list, tree or table's own box                             |
| `radius.sheet`          | A dialog, a popover, the command palette, a tour's card     |
| `field.minHeight`       | The least height of a text field                            |
| `button.sizes`          | Padding, radius and type role, per `small`/`medium`/`large` |
| `button.paint`          | Which palette tokens each variant and tone use              |
| `button.hoveredOpacity` | How far a filled button dims under the pointer              |
| `button.pressedOpacity` | How far it dims while held                                  |

The radii are named for the role a box plays, not for the widget it is
in, so one `field` serves several controls. A select's trigger does not
read `radius.field` yet: it keeps a 6 px radius whatever the group
says. They are here rather than on
`theme.shapes` on purpose: the shared scale has no name for 6 or 10,
and inventing one for a control's sake would put the library's taste in
everybody's vocabulary.

Type is not in the group at all. Every component's text names a role
of the theme's own typography, so a scale that changes `body` or
`bodySmall` restyles the library's text without a token.

### Remapping a variant

`button.paint` is the table of palette names, so your app can
change not only what a token is but which token a variant reaches for:

```ts
const theme = withThemeExtension(lightTheme, controlTokens, {
  ...controlTokens.defaults,
  button: {
    ...controlTokens.defaults.button,
    paint: {
      ...controlTokens.defaults.button.paint,
      filled: {
        ...controlTokens.defaults.button.paint.filled,
        accent: { background: 'secondary', foreground: 'surface' }
      }
    }
  }
});
```

Every value in that table is a palette name, which is why the table
says nothing about light and dark: `controlForeground` on
`controlBackground` is ink on chalk in one appearance and chalk on ink
in the other.

## Why not a prop

A colour prop on a library component forks the theme at every call
site. The first screen that passes one has restyled one button; the
next person to change the brand has to find all of them. A provider
restyles what is under it, including components that did not exist when
the theme was written, and it composes: a nested provider restyles a
region without touching the root.

The one place the library is deliberately leaky is layout. Every
component takes `width`, `margin`, `flexGrow` and the rest and spreads
them onto its own root, because a caller has to be able to place a
control. That is a position, not a style.

## Writing a component that reads the group

A component of your own can read the group too, so it restyles with
the library's controls. [Token groups of your own](/appearance/themes-and-the-environment)
shows how, with `themeTokenCell`.

## Next

[Button](/components/button) is the first control, and the one whose
sizes and paint the group's `button` tokens describe.
