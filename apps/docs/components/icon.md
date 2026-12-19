---
description: 'Icon: draw a small glyph from SVG path data, solid or as lines, in a theme colour, and decide whether a screen reader hears it.'
---

# Icon

`Icon` draws a small glyph from SVG path data: a tick, a box, a clock,
a warning. Use it for the symbols an interface is made of. Icon sets
ship their glyphs as path strings, so adopting one means pasting its
paths in. For a photo or a whole SVG file, use [Image](/components/image).

<LiveExample id="icon" height="220" />

<<< @/src/examples/IconExample.tsx#icons

The paths are ordinary strings, kept beside the component that uses
them:

<<< @/src/examples/IconExample.tsx#paths

## Solid, lines and holes

- **`style="fill"`**, the default, fills the shape, as the clock and the
  warning are.
- **`style="stroke"`** draws the path as lines, `strokeWidth` units
  wide, as the order steps are. The width is in `viewBox` units, so it
  scales with `size`.
- **`fillRule="evenodd"`** makes a shape inside another shape a hole.
  The clock's hands and the warning's mark are cut out this way. A path
  authored for `evenodd` and drawn with the default `nonzero` comes out
  as a solid blob, so use the rule the icon set says in its SVG's
  `fill-rule`.

One path has one colour. A two-colour mark is two `Icon`s stacked.

## Colour

`color` takes a palette name, such as `controlAccent` or `danger`, and
follows the theme like every other colour in the library. Switch this
site between light and dark and the icons above are drawn again in the
new palette. The difference from other components is that an icon's
colour is baked into its pixels, so a theme change draws each icon on
screen again rather than repainting it. [Icons](/media/icons) explains
how a path becomes pixels and what that costs.

## The props that matter

| Prop          | Type                     | Default             | What it does                                                    |
| ------------- | ------------------------ | ------------------- | --------------------------------------------------------------- |
| `path`        | `string`                 | required            | SVG path data, in the coordinates of `viewBox`.                 |
| `viewBox`     | `number`                 | `24`                | The side of the square the path is drawn in.                    |
| `size`        | `number`                 | `16`                | The side of the icon's box, in pixels.                          |
| `color`       | `UiColorValue`           | `controlForeground` | A palette name, or a colour.                                    |
| `style`       | `'fill' \| 'stroke'`     | `'fill'`            | A solid glyph, or a line one.                                   |
| `strokeWidth` | `number`                 | `2`                 | Line width for `style="stroke"`, in `viewBox` units.            |
| `fillRule`    | `'nonzero' \| 'evenodd'` | `'nonzero'`         | Which parts of a filled path are inside it.                     |
| `label`       | `string`                 | none                | What a screen reader reads. Without it, the icon is decorative. |
| `ref`         | `UiNodeRef`              | none                | Receives the node the glyph is drawn on.                        |

Every prop is followed, so an icon whose path or colour is bound to
state changes with it, as the steps' colours could follow the order's
status. `Icon` also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`.

## Keyboard, focus and screen readers

- An icon is not a tab stop and is not hit testable: a press goes
  through it to what it sits on, so an icon inside a button leaves the
  hover and the press to the button.
- With `label`, it is an `image` named by `label`. Give one only when
  the icon is the only thing that carries the meaning, as the low-stock
  warning is.
- Without `label`, it is not in the semantics tree. That is right for an
  icon beside the word it shows, such as "Packed", and for an icon
  inside a button, where the button holds the name.

## At a small width

`size` sets the box, and the icon does not shrink in a row, so the text
beside it gives way. The order steps' row has `flexWrap="wrap"`, so at
a narrow width the later steps move to a second line.

## When to use something else

- A photo, or a whole SVG file: [Image](/components/image).
- A count or a status word: [Badge](/components/badge).
- A button that shows only an icon: a [Button](/components/button) with
  the `Icon` as its child and a `label`, so the button has a name.

## Next

[Alert](/components/alert) starts the feedback components: a message
that stays on the page until its cause is dealt with.
