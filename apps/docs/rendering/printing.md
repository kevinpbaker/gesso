---
description: 'Print a component, or save it as a PDF file: pages of shapes and selectable text, with margins, a header, a footer and page numbers.'
---

# Printing and PDF files

The browser's own Print command prints the window, which is a picture of
a canvas with whatever happens to be on it. `exportPdf` and
`exportPages` lay a component out on paper instead: an invoice, a report
or a packing slip, over as many pages as it needs, with words that can be
selected and searched.

<LiveExample id="packingslip" height="340" />

<<< @/src/examples/PackingSlipExample.tsx#out

The slip is one component, shown in the window and drawn on both kinds of
paper:

<<< @/src/examples/PackingSlipExample.tsx#slip

- **`exportPdf`** resolves with a PDF file, as bytes, and the number of
  `pages` it came to.
- **`exportPages`** resolves with each page as an SVG file, for
  `native.print`, which shows the print dialog.

Both take the same options and cut pages in the same places. As with
[an SVG file](/rendering/export-svg), the component runs in a runtime of
its own, so give it what it draws as inputs.

## The paper

| Option             | What it does                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `page`             | `'A3'`, `'A4'` (the default), `'A5'`, `'Letter'`, `'Legal'`, or a `width` and `height` in CSS pixels          |
| `landscape`        | turns the paper on its side                                                                                   |
| `margin`           | the empty paper round the edge, in CSS pixels: one number, or one for each side; 48 (half an inch) by default |
| `scale`            | how large everything is drawn; at `0.8` a wide table has a quarter more room                                  |
| `header`, `footer` | drawn on every page inside the margins, from its `number` and the `count`                                     |
| `title`            | names the document, in the viewer's window and the print dialog                                               |
| `lang`             | the language of its words, for a program that reads a PDF aloud                                               |

There are 96 CSS pixels to the inch, on paper as on the screen, so 16 px
text is 12 points. The paper is left white: the theme's background is not
drawn unless you pass `transparent: false`.

For a drawing that is not a document, such as a chart or a plan, use
`page: 'content'`: one page the size of what is on it, `width` pixels
across, with no margin.

## Where pages are cut

What does not fit on a page goes on to the next, by these rules:

- A line of text is never cut in two, and neither is a picture that fits
  on a page.
- A box with a background or a border goes to the next page whole, if it
  is no taller than half a page. So does a painted node that fits on one.
- A box is cut after all where moving it would leave more than 60% of the
  page empty.
- A picture or a chart taller than a page is cut at the page's end and
  goes on from there on the next.
- Where lines side by side are at different heights, as in two columns,
  each goes on whichever page it fits on.

The body has the same room on every page: what the tallest header and
footer leave.

To start a page yourself, pass a list. Each item in it starts on a new
page:

```tsx
await exportPdf([<Cover report={report} />, <Figures report={report} />, <Notes report={report} />]);
```

## What is in a PDF file

Shapes stay shapes, so a line is sharp at any zoom. Letters are outlines
traced from the canvas, so any font the screen can draw looks the same on
every computer, and each knows its character, so text can be selected,
searched and copied, in every script. Shadows and blurs, which PDF has no
word for, are pictures at 288 pixels to the inch.

## Printing on a desktop

`native.print` shows the dialog of the webview the window is in. It has
run in Chrome. In a [desktop window](/structure/desktop-windows), a macOS
webview has no print dialog and answers `unsupported`, so save a PDF
there. Windows and Linux have not been tried.

An answer of `ok` means that the dialog was shown. No browser says
whether anything was printed.

## Limits

- **A document is laid out to 1,000,000 pixels down**, about 980 pages of
  A4. A taller one is cut off there, and `errors` says so. Give it in
  parts, as a list.
- **What is wider than the page is cut off at its edge.** Draw it at a
  smaller `scale`, or with `landscape`.
- **A PDF is not tagged.** A screen reader reads its words in the order
  they are drawn, with no headings or tables. Keep the screen's version
  for people who need those.
- **Links are drawn, and do nothing when clicked.**
- **A table's heading is not repeated** at the top of each page. Put it
  in `header` when the whole document is one table.
- **The limits of [an SVG file](/rendering/export-svg#limits) hold here
  too:** no backdrop blur, no scrollbars, and only the rows a list has
  built.

## Next

[Exporting an SVG file](/rendering/export-svg) is for one drawing that
someone goes on working on in another program.
