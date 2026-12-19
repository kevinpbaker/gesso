---
description: 'Draw your own content with a painter: the paint prop, the surface it draws on, when the picture is made again, measuring text, and naming the picture for a screen reader.'
---

# Painting your own content

Most of a Gesso screen is elements that the engine lays out and draws.
Some content has geometry of its own: a chart's line, a waveform, the
guides an editor draws over a selection. You draw that with a
**painter**: a `paint` node takes a `paint` prop, and the engine calls
its `draw` with a surface and the node's box.

<LiveExample id="paintedtrend" height="260" />

<<< @/src/examples/PaintedTrendExample.tsx#trend

Choose **Orders** and the line is drawn again from the other twelve
numbers. The painter itself is a plain function that returns the
`paint` value:

<<< @/src/examples/PaintedTrendExample.tsx#painter

## The surface

A `PaintSurface` works like a small canvas 2D context:

| Group             | Methods                                                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| State             | `save`, `restore`, `translate`, `scale`, `rotate`, `transform`, `alpha`, `blend`, `blur`                                                        |
| Paths             | `beginPath`, `moveTo`, `lineTo`, `quadraticCurveTo`, `bezierCurveTo`, `arc`, `rect`, `roundRect`, `closePath`, and SVG path data with `path(d)` |
| Drawing           | `fill`, `stroke`, `clip`, `fillColor`, `fillGradient`, `strokeColor`, `lineWidth`, `lineCap`, `lineJoin`, `lineDash`                            |
| Text and pictures | `text` (one line at a baseline), `measureText`, `image`                                                                                         |
| Masks             | `beginMaskedLayer`, `layerMask`, `endMaskedLayer`                                                                                               |

Colours are theme tokens such as `'primary'`, `'text'` and `'border'`,
so a painted node follows light and dark as an element does. A literal
colour also works.

What `draw` does is recorded, not drawn at once. The recording is played
on whichever backend draws the frame (see
[Canvas2D and WebGPU](/rendering/canvas2d-and-webgpu)) and on whichever
thread the runtime is on, so one painter works everywhere.

## When the picture is made again

`inputs` decides what a painted node costs. The picture is made when
an item in `inputs` changes, compared one by one with `Object.is`, and
at no other time. A painted node in a list that scrolls is not drawn
again on every frame.

- **Put in `inputs` everything `draw` reads that can change:** the
  data, the selection, the pointer's place for a readout. The example
  puts in the measure, because the measure decides the numbers.
- **Leave `inputs` out for a shape that never changes.** The picture
  is then made once.
- **Bind `paint` to a cell** when the painter itself depends on state,
  as `paint={computed(() => trendPaint(measure.value))}` does. A new
  value with new inputs makes the picture again.

`draw` gets a `PaintBox`: the node's width and height (its border box),
its four paddings, and `scale`, the physical pixels per logical pixel
the picture is made at. `1 / scale` is a hairline.

A node with no size from layout takes `intrinsicWidth` and
`intrinsicHeight` from the `paint` value, or zero. For a fixed vector
shape such as an icon, the `path` prop takes SVG path data and needs no
painter.

## Measuring text

A label often needs its size before it is drawn: the plate behind a
readout, a label kept inside the canvas. Two functions measure, and both
measure in the font `surface.text` draws with:

- **`surface.measureText(value, style)`** in a painter: the width.
- **`paintTextMetrics(value, style)`** from `gesso-core`, anywhere: the
  width, and the font's `ascent` and `descent`. It also works in a
  render worker and in code that paints nothing, such as laying out or
  hit-testing labels. `measurePaintText(value, style)` is the width
  alone.

<<< @/src/examples/PaintedTrendExample.tsx#readout

`ascent` and `descent` belong to the font, not to the glyphs, so "x"
and "Ág" give the same values in one font and size. Plates that say
different things are then one height, and a row of labels shares a
baseline.

## Naming the picture

Painted shapes are pixels, and the semantics tree does not see them.
Give the `paint` node `role="image"` and a `label` that says what the
picture shows, as the example does with the highest and lowest month.
The label is a cell, so it changes with the measure, and the record
changes with it.

<<< @/src/examples/PaintedTrendExample.spec.ts#record

A canvas people edit shape by shape needs more: each shape as a node a
screen reader can choose and an agent can act on. The
[canvas editing kit](/interaction/canvas-editing) gives you that.

## Limits

- **Painted text is one line.** Wrapping, bidirectional text, selection
  and find belong to the text element. A painter that needs them should
  put a text element over the painted node.
- **Without a canvas, text sizes are estimates.** In a test in Node with
  no DOM, a character is 0.55 em wide, and the font reaches 0.8 em up
  and 0.2 em down. Sizes still grow with the text. A spec that needs
  real widths runs in a browser.

## Next

[Canvas editing](/interaction/canvas-editing) turns painted shapes into
things a person can select, move and edit, with the keyboard and a
screen reader as well as a pointer.
