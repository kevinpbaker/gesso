---
description: 'How an Icon becomes pixels: the path rasteriser, what a raster is keyed on, what icons cost, and why a theme change draws them again.'
---

# Icons

An icon is a path, a size and a colour. Nothing is fetched and no SVG
file is parsed: you give `Icon` the `d` attribute from an icon set, and
the rasteriser draws that path into a bitmap. This page explains that
step and what it costs. For the component's props, labels and fill
rules, see [Icon](/components/icon).

<LiveExample id="mediaicons" height="300" />

<<< @/src/examples/MediaIconsExample.tsx#icons

Each step of the order is one `Icon` with a palette colour. The checks
on Paid and Packed agree on path, size and colour, so they are one
bitmap. The check on Delivered is the same path in `textMuted`, so it is
a second bitmap. Switch the site between light and dark and all three
are drawn again in the new theme's colours. The spec beside the example
counts three rasters for four icons, and three more after a theme
change.

## What a raster is keyed on

The rasteriser keys each bitmap on the icon's `IconSpec`:

| Field         | What it says                                                  |
| ------------- | ------------------------------------------------------------- |
| `path`        | SVG path data, in viewBox units                               |
| `viewBox`     | The side of the square the path was drawn in. 24 is the usual |
| `size`        | The side of the box the icon takes, in logical pixels         |
| `color`       | The colour after the palette name is resolved                 |
| `style`       | `fill` for a solid glyph, `stroke` for a line one             |
| `strokeWidth` | Line width for a stroked icon, in viewBox units               |
| `fillRule`    | `nonzero` or `evenodd`                                        |
| `scale`       | Physical pixels per logical pixel                             |

Two icons that agree on every field share one bitmap, however many
nodes show it. A `label` is not in the key: it names the node, not the
pixels.

## How a path becomes pixels

1. The rasteriser makes an `OffscreenCanvas` at `size` times `scale`.
2. One transform takes the path from viewBox units to the bitmap's
   physical pixels. A stroke width of 2 in a 24 viewBox is 2 units at
   any size.
3. The path is filled with the colour, or stroked with round caps and
   joins.
4. `createImageBitmap` turns the canvas into an `ImageBitmap`, and the
   `iconSource` modifier writes it onto the node's `image`.

From there an icon goes to the screen the same way a photo does. The
node is sized to the icon with `objectFit: 'fill'`, so nothing is
fitted. `OffscreenCanvas` exists in a worker and on the main thread, so
the drawing happens wherever the runtime runs.

## What icons cost

One `OffscreenCanvas` and one `createImageBitmap` for each distinct
icon:

- A toolbar of ten different icons in one colour is ten small
  textures.
- The same icon on twenty nodes is one bitmap, counted by its holders.
- The same icon in a hover colour is a second bitmap.
- A released bitmap stays cached until 64 others push it out. Eviction
  closes it.

Glyphs of text go through a separate atlas on the WebGPU backend.
Icons do not: each icon is an ordinary texture, the same as a photo.

## Why a theme change draws icons again

Everything else names a palette colour and resolves it at paint, so a
theme change costs only a repaint. An icon is pixels by the time it is
drawn, and pixels have a colour.

So the `iconSource` modifier resolves the colour when it rasterises,
against the theme the node is under, and listens for changes to that
environment. When a provider above swaps the theme, the modifier draws
the icon again in the new value and releases the old bitmap. The node
keeps its place in the tree; only its `image` changes. A colour that
the palette does not have falls back to the theme's `text` colour.

The same is true of a hover colour. An icon that changes colour on
hover is two bitmaps, not one bitmap drawn two ways.

## Sharp at every pixel ratio

The runtime tells the rasteriser the display's pixel ratio when it
starts and each time it is resized. When the ratio changes, for example
when a window moves to another screen, every icon on screen is drawn
again at the new scale. Before the runtime knows the ratio, the scale
is 2.

To choose the scale or the cache size yourself, supply a rasteriser
where the root is declared:

```ts
renderRoot(AppRoot).useMedia({ rasterizer: new IconRasterizer({ scale: 3, capacity: 128 }) });
```

A rasteriser that you supply keeps the scale you gave it: the runtime
does not change it. A spec
gives one to `renderTest` as `media: { rasterizer }`. The example's
spec gives it a recording canvas, through the `createCanvas` option, so
that it can count rasters without a GPU.

## Limits

- **One path, one colour.** A two-colour mark is two `Icon`s stacked.
- **Path data, not files.** `Icon` takes one path: no groups,
  transforms, gradients or `<use>`. A whole SVG file is an
  [Image](/media/images-and-the-resolver#svg-files) instead, drawn as
  vectors.
- **No pointer events.** An icon node is not hit-testable. The pointer
  target is the control the icon is in, which is also the node that
  needs the accessible name.

## Next

[Video on a canvas](/media/video) uses the same path as a picture, with
a new frame from a decoder on each tick of the animation driver.
