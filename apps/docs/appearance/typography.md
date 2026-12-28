---
description: 'Set text by role from the theme’s type scale, replace the scale with your own, and add roles of your own.'
---

# The type scale

A theme carries a type scale: six named roles, each a complete text
style. Write `textStyle="title"` on a text node and it takes the
`title` of the scale above it, so a theme can change every heading on a
screen without a change to the screen.

<LiveExample id="typography" height="380" />

<<< @/src/examples/TypographyExample.tsx#roles

No line on this product page names a size, a weight or a face. Choose
**Serif** and the same nodes take another scale: they are measured
again and the layout moves, and nothing is built again.

## Name the role, not the numbers

`textStyle` takes a role name. The name is looked up in the theme that
the element is under:

```tsx
<text text="Speckled mug" textStyle="headline" />
```

It replaces three numbers that would otherwise be repeated on every
heading and that no theme can change:

```tsx
<text text="Speckled mug" fontSize={24} fontWeight="600" lineHeight={32} />
```

A role on a container sets the type for everything inside it. The
example's column says `textStyle="body"`, so the description, which
names no style, is body text.

To change one field, set that prop beside the role. Each field falls
back on its own, so `<text textStyle="label" color="primary" />` takes
the size, weight and face of `label` and the palette's `primary` for its
colour. The category line in the example does this, and keeps its
colour when the scale changes. A number written on an element should be
rare: when you need the same one twice, the scale is missing a role.

## The six roles

`UiTypography` in `gesso-core` names six roles. The shipped scale sets
them to these values, in logical pixels:

| Role        | Size | Weight   | Line height | Letter spacing |
| ----------- | ---- | -------- | ----------- | -------------- |
| `headline`  | 24   | `'600'`  | 32          | -0.25          |
| `title`     | 20   | `'600'`  | 28          | 0              |
| `bodyLarge` | 16   | `normal` | 24          | 0              |
| `body`      | 14   | `normal` | 20          | 0              |
| `bodySmall` | 12   | `normal` | 16          | 0              |
| `label`     | 12   | `'500'`  | 16          | 0              |

Every role uses `system-ui, sans-serif`, the platform's own interface
face. The line heights sit on a 4-pixel grid. The colour is the
palette's `text` in `lightTheme` and in `darkTheme`.

## What a text style holds

A role is a `UiTextStyle`. Eight fields are required, and each one is
also a prop on a text node:

| Field           | Notes                                                     |
| --------------- | --------------------------------------------------------- |
| `fontFamily`    | A CSS family list, as a string                            |
| `fontSize`      | Logical pixels                                            |
| `fontWeight`    | `'normal'`, `'bold'`, or a weight such as `'600'`         |
| `lineHeight`    | Logical pixels, not a multiplier                          |
| `letterSpacing` | Logical pixels of extra space per character               |
| `color`         | The ink of text that names no colour                      |
| `textAlign`     | `start` (the default), `end`, `left`, `center` or `right` |
| `textDirection` | `ltr` or `rtl`                                            |

Optional fields cover the rest of CSS type: `fontStyle`, `fontStretch`,
`fontVariant`, `fontVariantNumeric`, `fontKerning`, the text decoration
fields, `textShadows` and `lang`.

The style carries a colour because it is what text inherits. A palette
answers a colour name such as `color="text"`, but text that names no
colour takes the colour of its style, and the theme's `text` only where
no style is provided. So a scale for a dark palette needs a light ink,
and a root provides `textStyle` beside `theme`, as
[Themes and the environment](/appearance/themes-and-the-environment#providing-a-theme)
explains.

## How a field is resolved

Each text property is resolved on its own, in this order:

1. The value set on the node.
2. The matching field of the style provided above the node.
3. The field of `defaultTextStyle`, which is 14 pixel `system-ui`. For
   the colour, it is the theme's `text`.

Because the fall-back is per field, a node that sets one property keeps
the rest of the scale. The spec beside the example checks this for the
category line.

## Replacing the scale

Build your scale from the shipped one, role by role, so that every
field you do not set (the colour above all) stays as it was:

<<< @/src/examples/TypographyExample.tsx#scale

Then put it on a theme and provide the theme. The example does this in
a `computed`, so the theme follows both the appearance and the setting:

<<< @/src/examples/TypographyExample.tsx#provide

A change of scale writes new values to the nodes that already exist. A
font size is an input to layout, so the text is measured again and the
boxes around it move in the same frame.

## Roles of your own

Six roles cover a document. An application usually needs more: a price,
a large display number, a strong line in a table. Declare the names on
`UiTypographyExtensions` so that `textStyle` accepts them:

```ts
declare module 'gesso-core' {
  interface UiTypographyExtensions {
    readonly price: unknown;
    readonly display: unknown;
  }
}
```

The value type is ignored; only the key counts. After the declaration,
`textStyle="price"` completes in the editor and `textStyle="prise"` is
a compile error. Then add the roles to the scale beside the six:

```ts
import { lightTheme, type UiTheme } from 'gesso-core';

const shopTheme: UiTheme = {
  ...lightTheme,
  typography: {
    ...lightTheme.typography,
    price: { ...lightTheme.typography.bodyLarge, fontWeight: '600', fontVariantNumeric: 'tabular-nums' },
    display: { ...lightTheme.typography.headline, fontSize: 44, lineHeight: 48 }
  },
  // Larger sizes for the same roles, used under a coarse pointer.
  touch: { typography: { display: { ...lightTheme.typography.headline, fontSize: 48, lineHeight: 52 } } }
};
```

A role name that the scale does not carry provides nothing, so the
text keeps the style it inherited. Scales are compared over every key
they carry, so a change to a role of your own repaints the text that
names it.

## Faces

A family is a string that the render worker resolves, so only the faces
it can see are available. A family that is missing falls back as in
CSS, and text is measured with the face that was used, so nothing is
placed wrong. To use a web font, declare it to the worker as
[Fonts](/appearance/fonts) shows. Wrapping, clamping and alignment are
the subject of [Text](/guide/text).

## Next

[Fonts](/appearance/fonts) shows how to load a face into the render
worker, so that a scale can name it.
