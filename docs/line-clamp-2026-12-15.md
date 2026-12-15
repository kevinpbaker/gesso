# Ellipsis after n lines, 2026-12-15

Does Gesso cut text with an ellipsis after n lines? Yes. One bug was found and fixed: a long word on a line above the last one. This note says what works, what was broken and what changed. It also says how Gesso's drawing compares with Chromium's.

## The API

Gesso does not take CSS here. A `Text` node uses two of its own props:

- `maxLines: n` keeps n lines. The box is n line-heights tall, not the full text's height.
- `textOverflow: 'ellipsis'` ends the last kept line in "…". It also ends any line that is wider than the box in "…".

Without `textOverflow`, `maxLines` only drops the lines below the nth. No ellipsis is drawn. This is unlike CSS `-webkit-line-clamp`, which always draws one. `textWrap: 'none'` with `textOverflow: 'ellipsis'` is the one-line `white-space: nowrap; text-overflow: ellipsis` form.

Here is where the code lives:

- `layoutParagraph` in `packages/core/src/layout/ParagraphLayout.ts` breaks the lines, clamps them, and fits the ellipsis by trimming one character at a time.
- `layoutTextLines` in `packages/core/src/rendering/TextRenderer.ts` places the lines for Canvas2D, WebGPU and the text raster cache. When an ellipsis is set, it draws no line wider than its box.
- `LayoutEngine` sizes the box from the clamped lines.

The API report did not change.

## What was broken

With `maxLines` and `textOverflow: 'ellipsis'`, only the last kept line got an ellipsis. A line above it could hold one word wider than the box, such as a long word or a URL. That line kept its full width. Paint draws no ellipsised line wider than its box, so the line was left empty.

For example, "Supercalifragilisticexpialidocious is a very long word indeed" was clamped to two lines in a 150 px box. Gesso drew a blank first line and then "is a very long wor…". Chromium drew "Supercalifragilistic…" over "is a very long wor…".

## What was fixed

- **Gesso** (`fix(core): a long word above a clamped last line ends in an ellipsis, not a blank line`). `layoutParagraph` now ellipsises every overflowing line, with or without a clamp, as CSS `text-overflow` does. Then it fits the ellipsis to the last kept line, as before. New tests in `ParagraphLayout.spec.ts` and `TextRenderer.spec.ts` fail on the old code.
- **Mockz handoff CSS** (`fix(handoff): …`). A clamp of two or more lines with an ellipsis was written as `-webkit-line-clamp` with `overflow: hidden` and no `text-overflow`. Chrome then cut a long word above the last line at the box edge, where the board shows "…". The handoff now writes `text-overflow: ellipsis` as well.

## Compared with Chromium

The same cases were drawn side by side in one headless Chromium page, with the same Noto fonts:

- on the left, a `div` with `display: -webkit-box; -webkit-line-clamp: n; overflow: hidden; text-overflow: ellipsis`;
- on the right, a canvas drawn by Gesso's `LayoutEngine` and `drawText` with the real `CanvasTextMeasurer`.

After the fix, both sides draw the same lines, cut at the same character, with the ellipsis in the same place. The box heights are the same in every case. These cases were checked:

- one line;
- the one-line `nowrap` form;
- 2, 3 and 5 lines, where the 5-line text fits and gets no ellipsis;
- short text under a 3-line clamp;
- a last kept line that ends exactly at the box edge, with more text after it. Both trim a character so the "…" fits.
- a long word on line 1 or line 2;
- a URL, with and without `break-word`;
- a bold span that runs through the clamp. The ellipsis is bold, as in Chromium.
- a coloured link span. The ellipsis takes the link colour.
- emoji, including a ZWJ family emoji;
- right-to-left Hebrew. The ellipsis is at the left end.
- Japanese;
- line-height 30, padding 10 and letter-spacing 2;
- a flex row child with `minWidth: 0`;
- widths 160, 220 and 320. The ellipsis moves as the text re-wraps.
- hard newlines.

There are two known differences, and both are intended:

- **Padding.** Under `-webkit-line-clamp`, Chromium lets the top of the next, hidden line show in the bottom padding. `overflow: hidden` clips at the padding box, not the content box. Gesso draws only the kept lines. Gesso was left as it is.
- **`maxLines` without `textOverflow`.** Gesso cuts the text with no ellipsis. CSS line-clamp always draws one. This is how Gesso's API works.

The paragraph conformance suite (`textConformance/cases.ts`) already compares clamped paragraphs with Chrome. It checks only where a truncated line starts, because Chrome does not say which characters the ellipsis replaced. The side-by-side drawing above checked where the ellipsis falls.

## Cache and re-clamping

A width change re-lays the text out. The ellipsis moves: at width 30 the text draws "ab cd / ef g…", and at width 48 it draws "ab cd ef / gh ij kl". The Canvas2D `TextRasterCache` reuses a raster only for the same box width and height and the same `maxLines` and `textOverflow`, so a resized clamp is drawn again. The paragraph cache's width-free shortcut (`layoutFitsAnyWidth`) is not used for an ellipsised clamp that has more lines than it keeps.

## In the budsense mocks

The mocks set the Gesso props directly. About 40 places use `maxLines` of 2 or more with `textOverflow="ellipsis"`: product and brand names, reviewer names, card titles, and print-card names. Many more use a one-line clamp. Before the fix, a name with one word too wide for its line above the last would have drawn a blank line on the board. This could happen with a narrow chip, a long brand word, or a URL. Some places use `maxLines` without `textOverflow`, such as `SheetFooter`'s summary. On the board those are cut with no ellipsis.
