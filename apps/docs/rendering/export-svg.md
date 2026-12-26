---
description: 'Save a component as an SVG file: shapes and text rather than a screenshot, drawn off screen at the size you give, with its fonts and pictures inside.'
---

# Exporting an SVG file

`exportSvg` draws a component to an SVG file: a chart for a report, a
label for a printer, a plan for someone who works in another program. The
file holds shapes and words, not pixels, so it stays sharp at any size
and its text can be selected and edited.

<LiveExample id="shelflabel" height="220" />

<<< @/src/examples/ShelfLabelExample.tsx#save

The label in the file is the component the window shows, given the same
inputs:

<<< @/src/examples/ShelfLabelExample.tsx#label

`exportSvg` lays the component out off screen, waits for its pictures,
and hands its nodes to the renderer that draws the window. That renderer
draws on a canvas that keeps the calls instead of making pixels, so
paint order, clips and geometry are the screen's.

## Give it what it draws

The component runs in a runtime of its own. It has none of the window's
state: not its services, its scroll position or what is typed in a
field. Write the part you export as a component that takes its data as
inputs, and pass them, as `product` is passed above.

| Option         | What it does                                                            |
| -------------- | ----------------------------------------------------------------------- |
| `width`        | the width it is laid out in, in logical pixels                          |
| `height`       | its height; left out, it is as tall as its content                      |
| `title`        | names the drawing, for a screen reader and for viewers that show a name |
| `theme`        | the theme it is drawn in; the default is `lightTheme`                   |
| `services`     | what components inside it inject                                        |
| `transparent`  | leaves the background out                                               |
| `text`         | `'text'`, or `'shapes'` to draw letters as outlines                     |
| `embedFonts`   | whether the application's font files go in the file; `true` by default  |
| `fonts`        | fonts you gave `useFonts` as bytes, for the file to carry               |
| `imageDensity` | the most pixels a picture keeps per logical pixel; 3 by default         |

The result has the `svg` string, its `width` and `height`, and what went
wrong: `errors` thrown while it was laid out, and pictures that were
`unloaded` or `failed` and so are not in the file.

Save the string with [`NativeService`](/structure/desktop-platform), which
shows a save dialog on a desktop and the browser's own on the web.

## Text and fonts

A font you load with [`useFonts`](/appearance/fonts) is embedded, if the
drawing's words use it. Browsers read an embedded font. Most design
programs do not, and use the font only if it is installed. A system font
has no file a page can read, so it is never embedded, and another
computer may use a different one.

Use `text: 'shapes'` when the letters must look the same everywhere. Each
one becomes an outline, traced from the canvas, so it works for any font
the screen can draw. The words can then no longer be selected, searched
or edited, and an emoji that has colours of its own stays text.

## What it costs an application

`gesso-framework/export` is an entry of its own, so an application that
does not export downloads none of it. Import it in the click handler, as
the example does, and one that does export downloads it on the first
click.

## Limits

- **A backdrop blur is left out.** What lies behind the node is drawn
  sharp. Every other effect is in the file, including shadows, blend
  modes and masks, but a program that is not a browser may not read all
  of them.
- **A list that builds only its visible rows exports those rows.** Give
  the component the rows you want on the page, in a plain `Each`.
- **Scrollbars, the caret and the focus ring are not drawn.**
- **It runs where there is a canvas,** in a browser or a desktop window.
  In Node, text is placed by estimated widths and pictures are missing,
  which is enough for a test.

## Next

[Canvas2D and WebGPU](/rendering/canvas2d-and-webgpu) explains the
renderer that draws both the window and the file.
