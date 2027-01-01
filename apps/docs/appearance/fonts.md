---
description: 'Declare a web font to the render worker, name it in the type scale, set figures in tabular widths, and know what text does while the file loads.'
---

# Fonts

A canvas draws text with the fonts that its own thread can see. A web
font that the page loaded with `@font-face` is not one of them, because
the render worker has a font set of its own. Declare the font with
`useFonts`, and Gesso loads it into the worker and lays the tree out
again when it arrives.

<LiveExample id="fonts" height="320" />

<<< @/src/examples/FontsExample.tsx#declare

The order summary is set in Inter, the face this site's own text uses,
so the canvas matches the page around it. On a first visit, the text
draws in `system-ui` for a moment and then moves once, when the file
arrives.

## Declaring a family

Declare fonts where the app is built, in the render worker entry:

```ts
renderRoot(AppRoot).useFonts(SHOP_FONTS);
```

Each family has a `family` name, its `faces` and a `fallback` stack.
Each face is a `@font-face` rule in object form:

| Field                                                  | What it is                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------- |
| `source`                                               | A URL the worker can fetch, or an `ArrayBuffer` of the font |
| `weight`                                               | `400`, or a range such as `'100 900'` for a variable face   |
| `style`                                                | `'normal'`, `'italic'` or `'oblique'`                       |
| `stretch`, `unicodeRange`, `display`                   | As in CSS                                                   |
| `ascentOverride`, `descentOverride`, `lineGapOverride` | Vertical metrics as CSS percentages, such as `'110%'`       |

A family may also give `faceFamily`, a different name to add its faces
under. Use it when two declarations would otherwise share a name that
differs only in case, since CSS matches family names in any case.

On a single thread, `createSyncApp(AppRoot).useFonts([...])` does the
same, and loads into `document.fonts`.

## Naming the family

Text names the family alone. The fallback stack is declared once and
added everywhere Gesso builds a font string, so the measurer and both
renderers all read `Inter` as `Inter, system-ui, sans-serif`. A family
that nobody declared falls back to sans-serif. A list such as
`'Georgia, serif'` is used as you give it.

Name the family in the type scale, not on a container. A role on a text
node, such as `textStyle="title"`, brings the role's whole style, and
that style's family replaces a `fontFamily` set on a box above. So the
example puts Inter in every role of the theme's scale:

<<< @/src/examples/FontsExample.tsx#scale

Then every role under that theme is set in Inter, as
[the type scale](/appearance/typography#replacing-the-scale) explains.

## While the file loads

Text draws in the fallback until the family's faces have loaded, then
moves once, as `font-display: swap` moves it. The move is a full pass:
every cached width is dropped, the WebGPU glyph atlas is cleared, and
the tree is measured again, because a width measured in the fallback is
wrong in the real face. The runtime makes that pass once per family. It
waits up to 100 ms after the first face settles for the rest of the
family, so four weights that arrive together cost one pass.

A component that would rather wait than show the fallback can ask the
`FontService`:

```tsx
import { FontService, internalState, Show, type ComponentContext } from 'gesso-framework';

function PriceBoard(_inputs: unknown, ctx: ComponentContext) {
  const fonts = ctx.inject(FontService);
  const ready = internalState(fonts.statusOf('Inter') === 'loaded');
  void fonts.ready.then(() => (ready.value = true));
  return <Show when={ready}>{() => <Prices />}</Show>;
}
```

`statusOf(family)` answers `'loading'`, `'loaded'` or `'error'`. It
answers `'undeclared'` for a family nobody declared, and
`'unavailable'` on a thread with no font set, such as a test run. There
the fallback stack is still registered and text still draws. `ready`
resolves once every declared face has loaded or failed.

## Tabular figures

In most fonts, digits have different widths: "1" is narrower than "4".
A price list or a counter then moves sideways as its numbers change.
Set `fontVariantNumeric="tabular-nums"` on the text to give every digit
one width, as CSS `font-variant-numeric: tabular-nums` does. The prices
in the example do this, so their digits line up in a column.

A canvas cannot turn on a font feature, so the first time text asks for
tabular figures, Gesso adds the family's faces again under a second
name with the `tnum` feature turned on, and puts that name first in the
stack. Until those faces load, the digits draw in the plain faces.

It does not reach:

- A family that was not declared with `useFonts`, `system-ui` included.
  Gesso has no file to make the second family from.
- A font with no `tnum` feature, as in CSS.
- Other `font-variant-numeric` values. Only `normal` and
  `tabular-nums` exist.

## Limits

- Faces are shared by every runtime on a thread. Two runtimes that
  declare the same URL share one `FontFace`, and disposing a runtime
  never removes a face that another may be drawing with. Faces from an
  `ArrayBuffer` are not shared.
- A face that fails leaves its family in the fallback with the status
  `'error'`. Nothing retries it.
- The shell does not preload fonts. The worker fetches them when it
  starts, which is the earliest time it exists.

## Next

[Motion](/appearance/motion) makes a property travel to its new value
instead of jumping there.
